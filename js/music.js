/* Esar Music: an artist account beside the personal one, songs, and how much each song is used. */
import { R, get, set, push, update, remove } from "./fb.js";
import { h, safe, toast, fail, user, nameOf, photoOf, avatar, pick, upload, state, uid, ic } from "./ui.js";
import { w, s } from "./words.js";
import { feed } from "./posts.js";
import { api } from "./api.js";

const val = async path => (await get(R(path))).val() || {};
const clock = n => `${Math.floor((n || 0) / 60)}:${String(Math.round(n || 0) % 60).padStart(2, "0")}`;
const monthStart = () => new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();

/* posts that use a song, different people, and different people this month (what payouts will count) */
export function usage(uses) {
  const list = Object.values(uses || {}), others = list.filter(x => x?.uid);
  return { posts: others.length, people: new Set(others.map(x => x.uid)).size, month: new Set(others.filter(x => x.time >= monthStart()).map(x => x.uid)).size };
}
export async function songList() {
  const [songs, uses] = await Promise.all([val("songs"), val("songUses").catch(() => ({}))]);
  return Object.entries(songs).filter(([, x]) => safe(x.url)).map(([id, x]) => ({ ...x, id, ...usage(uses[id]) }))
    .sort((a, b) => b.people - a.people || (b.createdAt || 0) - (a.createdAt || 0));
}
export const useSound = song => { try { sessionStorage.setItem("esar-sound", JSON.stringify(song)); } catch {} location.hash = "#/create"; };
export const soundToUse = () => { try { const x = JSON.parse(sessionStorage.getItem("esar-sound")); sessionStorage.removeItem("esar-sound"); return x; } catch { return null; } };

let player = null, playingBtn = null;
export const stopSong = () => { player?.pause(); playingBtn?.replaceChildren(ic("play")); player = playingBtn = null; };
function playButton(song) {
  const b = h("button", { type: "button", class: "mu-play", "aria-label": "play", onclick: e => {
    e.preventDefault(); e.stopPropagation();
    const same = playingBtn === b;
    stopSong();
    if (same) return;
    player = new Audio(song.url); playingBtn = b; b.replaceChildren(ic("pause"));
    player.onended = stopSong;
    player.play().catch(() => { stopSong(); toast(s("That song could not play")); });
  } }, ic("play"));
  return b;
}
export function songRow(song, ...right) {
  return h("div", { class: "mu-row" },
    h("span", { class: "mu-cover", style: safe(song.cover) ? `background-image:url("${encodeURI(song.cover)}")` : "" }, playButton(song)),
    h("a", { class: "grow", href: "#/music/song/" + song.id }, h("b", { dir: "auto" }, song.title),
      h("small", {}, `${song.artist} · ${clock(song.duration)} · ${song.people || 0} `, w("creators"))),
    right);
}

/* ---------- stolen songs ---------- */
const amAdmin = () => api("/music/admin").then(x => !!x.admin).catch(() => false);
const explain = e => toast(s(e.message === "admin_only" ? "Only the Esar admin can do this" : e.message === "too_many_requests" ? "Wait a moment and try again" : "The server could not do that. Try again."));
function report(songId) {
  const why = prompt(s("Why are you reporting this song? For example: it is my song."));
  if (why === null) return;
  api("/music/report", { songId, reason: why }).then(() => toast(s("Thank you. We will check this song."))).catch(explain);
}
async function takeDown(song, button, done) {
  if (!confirm(s("Remove this song from Esar and from every video that uses it?") + "\n\n" + song.title + " - " + song.artist)) return;
  button.disabled = true;
  try {
    const r = await api("/music/remove", { songId: song.id });
    alert(s("Song removed. Videos fixed:") + " " + r.posts + (r.file === "deleted" ? "" : "\n" + s("Delete the audio file yourself in Cloudinary:") + " " + r.publicId));
    done();
  } catch (e) { explain(e); button.disabled = false; }
}
/* the admin's list of reported songs; stays empty for everyone else */
function reported() {
  const box = h("div", {});
  const draw = async () => {
    if (!await amAdmin()) return;
    const { reports = [] } = await api("/music/reports");
    box.replaceChildren(...(reports.length ? [h("h3", { class: "muted" }, w("Reported songs")), h("div", { class: "sgroup" }, reports.map(r => h("div", { class: "mu-report" },
      h("a", { href: "#/music/song/" + r.songId }, h("b", { dir: "auto" }, r.title + " - " + r.artist), h("small", {}, r.count + " ", w("reports"))),
      r.reasons.map(x => h("p", { dir: "auto" }, x)),
      h("div", { class: "mu-actions" }, h("button", { type: "button", class: "mu-danger", onclick: e => takeDown({ id: r.songId, title: r.title, artist: r.artist }, e.currentTarget, draw) }, w("Remove song")),
        h("button", { type: "button", class: "tg-follow on", onclick: () => api("/music/dismiss", { songId: r.songId }).then(draw).catch(explain) }, w("Keep it"))))))] : []));
  };
  draw().catch(e => console.warn(e));
  return box;
}

/* ---------- pages ---------- */
function home() {
  const list = h("div", { class: "sgroup" }, h("p", { class: "muted center pad" }, s("Loading…")));
  const find = h("input", { type: "search", class: "mu-find", placeholder: s("Search songs or artists"), oninput: () => {
    const q = find.value.trim().toLowerCase();
    [...list.children].forEach(x => x.hidden = !x.textContent.toLowerCase().includes(q));
  } });
  songList().then(songs => list.replaceChildren(...(songs.length ? songs.map(x => songRow(x, h("button", { type: "button", class: "tg-follow", onclick: () => useSound(x) }, w("Use"))))
    : [h("p", { class: "muted center pad" }, w("No songs yet. Artists, be the first to upload."))]))).catch(e => { list.replaceChildren(); fail(e); });
  return [h("a", { class: "mu-hero", href: "#/music/studio" }, ic("micro"), h("div", {}, h("b", {}, w("Are you a musician?")), h("small", {}, w("Open your artist account and upload your songs")))), reported(), find, list];
}

function songPage(id) {
  const head = h("div", {}), posts = h("div", {});
  val("songs/" + id).then(async x => {
    if (!x.url) return head.replaceChildren(h("p", { class: "muted center" }, w("This song was removed")));
    const song = { ...x, id, ...usage(await val("songUses/" + id).catch(() => ({}))) };
    head.replaceChildren(h("div", { class: "sgroup" }, songRow(song)),
      h("div", { class: "mu-actions" }, h("button", { type: "button", class: "tg-follow", onclick: () => useSound(song) }, w("Use this sound")),
        h("a", { class: "tg-follow on", href: "#/music/artist/" + song.artistId }, w("Artist page"))));
    const rights = h("div", { class: "mu-rights" });
    if (song.ownerUid !== uid()) rights.append(h("button", { type: "button", class: "mu-link", onclick: () => report(id) }, w("Report song")));
    head.append(rights);
    amAdmin().then(yes => yes && rights.append(h("button", { type: "button", class: "mu-danger", onclick: e => takeDown(song, e.currentTarget, () => location.hash = "#/music") }, w("Remove song"))));
    posts.replaceChildren(feed({ sound: id }));
  }).catch(fail);
  return [head, posts];
}

function artistPage(id) {
  const box = h("div", {});
  Promise.all([val("musicians/" + id), songList()]).then(([a, songs]) => {
    const mine = songs.filter(x => x.artistId === id);
    box.replaceChildren(h("div", { class: "mu-artist" }, avatar(a.photo, a.stageName || "A", 92), h("h2", {}, a.stageName || "Artist"), a.bio ? h("p", { dir: "auto" }, a.bio) : null,
      h("small", { class: "muted" }, mine.length + " " + s("songs"))), h("div", { class: "sgroup" }, mine.map(x => songRow(x, h("button", { type: "button", class: "tg-follow", onclick: () => useSound(x) }, w("Use"))))));
  }).catch(fail);
  return [box];
}

/* my artist account */
function studio() {
  const box = h("div", {}, h("p", { class: "muted center pad" }, s("Loading…")));
  const me = uid();
  const draw = async () => {
    const artist = await val("musicians/" + me);
    if (!artist.stageName) return box.replaceChildren(profileForm({}));
    const [songs, posts] = await Promise.all([songList(), val("songUses").catch(() => ({}))]);
    const mine = songs.filter(x => x.artistId === me);
    /* views of the videos made with my songs */
    const ids = mine.flatMap(x => Object.keys(posts[x.id] || {})).slice(-300);
    const views = (await Promise.all(ids.map(p => get(R(`posts/${p}/views`)).then(v => Number(v.val()) || 0).catch(() => 0)))).reduce((a, b) => a + b, 0);
    const stat = (n, label) => h("div", {}, h("b", {}, String(n)), h("small", {}, w(label)));
    box.replaceChildren(
      h("div", { class: "mu-artist" }, avatar(artist.photo, artist.stageName, 84), h("h2", {}, artist.stageName),
        h("small", { class: "muted" }, w("Artist account"), " · ", h("a", { href: "#/u/" + me }, w("Switch to personal account")))),
      h("div", { class: "mu-stats" }, stat(mine.length, "Songs"), stat(mine.reduce((n, x) => n + x.posts, 0), "Posts using them"), stat(views, "Views"), stat(mine.reduce((n, x) => n + x.month, 0), "Creators this month")),
      h("div", { class: "mu-pay" }, ic("lock"), h("p", {}, w("Payouts will go to your Esar Pay account when it opens. They will count the different people who use your songs, not repeat posts."))),
      h("button", { type: "button", class: "mu-big", onclick: () => box.replaceChildren(songForm(artist)) }, w("Upload a song")),
      h("div", { class: "sgroup" }, mine.length ? mine.map(x => songRow(x, h("button", { type: "button", class: "mu-del", "aria-label": "delete", onclick: () => confirm(s("Delete this song?")) && remove(R("songs/" + x.id)).then(draw).catch(fail) }, ic("trash"))))
        : h("p", { class: "muted center pad" }, w("Your songs will show here."))),
      h("button", { type: "button", class: "mu-link", onclick: () => box.replaceChildren(profileForm(artist)) }, w("Edit artist profile")));
  };
  function profileForm(a) {
    let photo = a.photo || "";
    const name = h("input", { maxlength: 40, placeholder: s("Stage name"), value: a.stageName || "" }), bio = h("textarea", { maxlength: 300, placeholder: s("About your music"), value: a.bio || "" });
    const face = h("button", { type: "button", class: "mu-face" }, avatar(photo, a.stageName || "A", 92), h("small", {}, w("Artist photo")));
    face.onclick = async () => {
      const f = (await pick("image/*"))[0];
      if (!f) return;
      face.disabled = true;
      try { photo = (await upload(f, "image")).secure_url; face.firstChild.replaceWith(avatar(photo, name.value || "A", 92)); } catch (e) { fail(e); }
      face.disabled = false;
    };
    return h("form", { class: "mu-form", onsubmit: async e => {
      e.preventDefault();
      if (!name.value.trim()) return toast(s("Enter your stage name"));
      try { await update(R("musicians/" + me), { ownerUid: me, stageName: name.value.trim(), bio: bio.value.trim(), photo, createdAt: a.createdAt || Date.now() }); await draw(); }
      catch (err) { fail(err); }
    } }, h("p", { class: "muted center" }, w("This is your music identity, separate from your personal profile.")), face, name, bio, h("button", { class: "mu-big" }, w("Save artist account")));
  }
  function songForm(artist) {
    let file = null, cover = null;
    const title = h("input", { maxlength: 80, placeholder: s("Song title") });
    const audio = h("button", { type: "button", class: "mu-pick" }, ic("micro"), h("span", {}, w("Choose the audio file")));
    audio.onclick = async () => { file = (await pick("audio/*"))[0] || file; if (file) { audio.lastChild.textContent = file.name; title.value ||= file.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 80); } };
    const art = h("button", { type: "button", class: "mu-pick" }, ic("image"), h("span", {}, w("Cover picture (optional)")));
    art.onclick = async () => { cover = (await pick("image/*"))[0] || cover; if (cover) art.lastChild.textContent = cover.name; };
    const own = h("input", { type: "checkbox" }), send = h("button", { class: "mu-big" }, w("Publish song"));
    return h("form", { class: "mu-form", onsubmit: async e => {
      e.preventDefault();
      if (!file || !title.value.trim()) return toast(s("Choose a file and a title"));
      if (!own.checked) return toast(s("Confirm that this song is yours to share"));
      if (file.size > 20 * 1048576) return toast(s("The song must be under 20 MB"));
      send.disabled = true; send.textContent = s("Uploading…");
      try {
        const done = await upload(file, "video"), pic = cover ? (await upload(cover, "image")).secure_url : artist.photo || "";
        await set(push(R("songs")), { artistId: me, ownerUid: me, artist: artist.stageName, title: title.value.trim(), url: done.secure_url, publicId: done.public_id || "",
          duration: Math.round(done.duration || 0), cover: pic, createdAt: Date.now() });
        await draw();
      } catch (err) { fail(err); send.disabled = false; send.textContent = s("Publish song"); }
    } }, title, audio, art, h("label", { class: "mu-own" }, own, h("span", {}, w("I made this song or have the right to share it"))), send,
      h("button", { type: "button", class: "mu-link", onclick: draw }, w("Cancel")));
  }
  draw().catch(e => { box.replaceChildren(h("p", { class: "muted center pad" }, w("Music is not switched on yet. Publish the new database rules."))); console.error(e); });
  return [box];
}

export function music(part, id) {
  stopSong();
  state.subs.push(stopSong);
  return part === "studio" ? studio() : part === "song" && id ? songPage(id) : part === "artist" && id ? artistPage(id) : home();
}
