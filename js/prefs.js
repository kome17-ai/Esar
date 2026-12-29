/* Feed preferences, kept on this phone */
let p = { video: true, text: true, image: true, following: false };
try { Object.assign(p, JSON.parse(localStorage.getItem("esar-feed") || "{}")); } catch {}
let mine = {};

export const feedPrefs = {
  get: k => p[k],
  set(k, v) { p[k] = v; try { localStorage.setItem("esar-feed", JSON.stringify(p)); } catch {} },
  following(list, me) { mine = { ...list, [me]: true }; },
  follows: id => !!mine[id],
  allows(post) {
    if (p.following && !mine[post.author_uid || post.authorUid || post.uid]) return false;
    const kind = post.mediaType === "video" || post.videoUrl ? "video" : post.mediaUrl || post.mediaUrls || post.imageUrl ? "image" : "text";
    return p[kind] !== false;
  }
};
