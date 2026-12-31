/* EsarPay counts in XAF (FCFA); every price is shown in the person's own currency. */
import { SERVER } from "./api.js";
import { state } from "./ui.js";

export const CURRENCIES = ["XAF","XOF","NGN","ZAR","USD","EUR","GBP","GHS","KES","UGX","TZS","RWF","ZMW","EGP","MAD","DZD","TND","ETB","CDF","AOA",
  "MZN","BWP","NAD","GMD","GNF","LRD","SLE","MWK","MUR","CAD","AUD","NZD","CHF","SEK","NOK","DKK","PLN","TRY","RUB","UAH",
  "INR","PKR","BDT","CNY","JPY","KRW","IDR","MYR","PHP","THB","VND","SGD","HKD","AED","SAR","QAR","ILS","BRL","MXN","ARS","COP","CLP","PEN"];
const BY_COUNTRY = {};
("XAF:CM GA CG TD CF GQ|XOF:CI SN ML BF BJ TG NE GW|NGN:NG|ZAR:ZA LS|USD:US EC SV PA ZW|EUR:FR DE IT ES PT BE NL IE AT FI GR|GBP:GB|GHS:GH|KES:KE|UGX:UG|TZS:TZ|RWF:RW|ZMW:ZM|EGP:EG|MAD:MA|DZD:DZ|TND:TN|ETB:ET|CDF:CD|AOA:AO|MZN:MZ|BWP:BW|NAD:NA|GMD:GM|GNF:GN|LRD:LR|SLE:SL|MWK:MW|MUR:MU|CAD:CA|AUD:AU|NZD:NZ|CHF:CH|SEK:SE|NOK:NO|DKK:DK|PLN:PL|TRY:TR|RUB:RU|UAH:UA|INR:IN|PKR:PK|BDT:BD|CNY:CN|JPY:JP|KRW:KR|IDR:ID|MYR:MY|PHP:PH|THB:TH|VND:VN|SGD:SG|HKD:HK|AED:AE|SAR:SA|QAR:QA|ILS:IL|BRL:BR|MXN:MX|ARS:AR|COP:CO|CLP:CL|PEN:PE")
  .split("|").forEach(x => { const [c, list] = x.split(":"); list.split(" ").forEach(cc => BY_COUNTRY[cc] = c); });
const DIAL = { 237:"CM",234:"NG",27:"ZA",233:"GH",254:"KE",256:"UG",255:"TZ",250:"RW",225:"CI",221:"SN",223:"ML",226:"BF",229:"BJ",228:"TG",227:"NE",241:"GA",242:"CG",235:"TD",236:"CF",240:"GQ",243:"CD",244:"AO",260:"ZM",263:"ZW",20:"EG",212:"MA",213:"DZ",216:"TN",251:"ET",231:"LR",232:"SL",224:"GN",220:"GM",265:"MW",258:"MZ",267:"BW",264:"NA",1:"US",44:"GB",33:"FR",49:"DE",39:"IT",34:"ES",91:"IN",92:"PK",86:"CN",971:"AE",966:"SA",974:"QA",55:"BR",52:"MX",7:"RU",90:"TR",81:"JP",82:"KR",61:"AU" };

let rates = null, loading = null;
try { rates = JSON.parse(localStorage.getItem("esar-rates") || "null"); } catch {}
export const ready = () => loading ||= fetch(SERVER + "/currency/rates").then(r => r.json()).then(d => {
  if (d.perUsd?.XAF) { rates = d.perUsd; try { localStorage.setItem("esar-rates", JSON.stringify(rates)); } catch {} }
}).catch(() => { loading = null; });

function fromPhone() {
  const p = String(state.me?.phone || "").replace(/\D/g, "");
  if (!String(state.me?.phone || "").startsWith("+")) return "";
  for (const n of [3, 2, 1]) if (DIAL[p.slice(0, n)]) return BY_COUNTRY[DIAL[p.slice(0, n)]];
  return "";
}
export function currency() {
  let picked = "";
  try { picked = localStorage.getItem("esar-currency") || ""; } catch {}
  return picked || fromPhone() || BY_COUNTRY[navigator.language?.split("-")[1]?.toUpperCase()] || "XAF";
}
export const setCurrency = c => { try { localStorage.setItem("esar-currency", c); } catch {} };
export const convert = (xaf, c = currency()) => rates?.[c] && rates.XAF ? xaf / rates.XAF * rates[c] : null;
export function money(xaf, c = currency()) {
  let v = convert(Number(xaf) || 0, c);
  if (v == null) { v = Number(xaf) || 0; c = "XAF"; }
  if (c === "XAF") return Math.round(v).toLocaleString("en") + " FCFA";
  try { return new Intl.NumberFormat("en", { style: "currency", currency: c, currencyDisplay: "narrowSymbol", maximumFractionDigits: v >= 1000 ? 0 : 2 }).format(v) + " " + c; }
  catch { return v.toFixed(2) + " " + c; }
}
