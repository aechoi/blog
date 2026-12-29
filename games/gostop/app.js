// The first screen, the lobby, and which backend the table plays on.
//   served by python -m gostop.table : straight to the table, on the Python server
//   anywhere else (a static site)    : home screen -> solo, host or join
import { startTable, stopTable, ServerBackend } from "./table.js";
import { SoloBackend, Host, Guest, CPU_KINDS, cleanCode, token } from "./online.js";
import { unlock } from "./audio.js";

const $ = (s) => document.querySelector(s);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const screens = ["#home", "#lobby", "#table-ui"];
function showScreen(id) {
  for (const s of screens) $(s).classList.toggle("hidden", s !== id);
  if (id !== "#table-ui") stopTable();
}

let host = null, guest = null;

// ------------------------------------------------------------------ home
function myName() { return $("#myName").value.trim().slice(0, 20); }
function needName() {
  if (myName()) { localStorage.setItem("gs-name", myName()); return false; }
  $("#homeMsg").textContent = "Type your name first, so the others know who you are.";
  $("#myName").focus();
  return true;
}
function home(msg = "") {
  leaveRoom();
  history.replaceState(null, "", location.pathname);
  showScreen("#home");
  $("#homeMsg").textContent = msg;
}

$("#soloBtn").onclick = () => {
  unlock();
  const name = myName() || "You";
  const saved = JSON.parse(localStorage.getItem("gs-solo-cpus") || "null");
  const be = new SoloBackend(Array.isArray(saved) && saved.length >= 2 ? saved : ["Greedy", "Random", "Greedy"], name);
  const call = be.call.bind(be);
  be.call = async (path, body) => {           // remember the CPUs picked
    const r = await call(path, body);
    if (path === "/api/new") localStorage.setItem("gs-solo-cpus", JSON.stringify(body.cpus));
    return r;
  };
  showScreen("#table-ui");
  menuButton("Menu", () => home());
  startTable(be, {});
};

$("#hostBtn").onclick = async () => {
  if (needName()) return;
  unlock();
  $("#homeMsg").textContent = "Opening a room…";
  leaveRoom();
  host = new Host({
    name: myName(),
    onLobby: (l) => { if (!host.core) drawLobby(l, true); },
    onError: (e) => toastHome(`Connection trouble: ${e.type || e}`),
  });
  try {
    const code = await host.open();
    history.replaceState(null, "", `${location.pathname}?room=${code}`);
    showScreen("#lobby");
    if (!host.seats.some(s => s.kind !== "person")) { /* start with just you; add CPUs as wanted */ }
    drawLobby(host.lobby(), true);
  } catch (e) {
    host = null;
    $("#homeMsg").textContent = "Couldn't open a room. Check the internet connection and try again.";
  }
};

$("#joinCode").oninput = (e) => { e.target.value = cleanCode(e.target.value); };
$("#joinCode").onkeydown = (e) => { if (e.key === "Enter") $("#joinBtn").click(); };
$("#joinBtn").onclick = () => join(cleanCode($("#joinCode").value));

async function join(code) {
  if (code.length !== 4) { $("#homeMsg").textContent = "Room codes have 4 letters."; $("#joinCode").focus(); return; }
  if (needName()) return;
  unlock();
  leaveRoom();
  $("#homeMsg").textContent = `Looking for room ${code}…`;
  const g = guest = new Guest({
    name: myName(), code,
    onLobby: (l) => { if (guest !== g) return; showScreen("#lobby"); drawLobby(l, false); },
    onStart: (be, seat) => {
      if (guest !== g) return;
      showScreen("#table-ui");
      menuButton("Leave", () => { if (confirm("Leave the game? The others will wait for you to come back.")) home(); });
      startTable(be, { code, newGame: false, onEnded: () => { /* back to the lobby: the host sends it */ } });
    },
    onEnded: (closed) => { if (guest !== g) return; if (closed) home("The host closed the room."); else { showScreen("#lobby"); } },
    onRefused: (why) => { if (guest === g) home(why); },
    onStatus: (st) => {
      if (guest !== g) return;
      if (st === "lost") toastHome("Lost the connection. Trying to reconnect…");
      if (st === "gone") home("Couldn't reach the host any more.");
    },
  });
  try {
    await g.connect();
    history.replaceState(null, "", `${location.pathname}?room=${code}`);
  } catch (e) {
    if (guest === g) { guest = null; g.leave(); $("#homeMsg").textContent = `No room ${code} is open. Check the code with the host.`; }
  }
}

function leaveRoom() {
  if (host) { host.close(); host = null; }
  if (guest) { guest.leave(); guest = null; }
}
function toastHome(msg) {
  const t = $("#toast"); t.textContent = msg; t.className = ""; t.style.display = "block";
  clearTimeout(t._h); t._h = setTimeout(() => t.style.display = "none", 4000);
}
function menuButton(label, fn) {
  const b = $("#homeBtn");
  b.textContent = label; b.classList.remove("hidden"); b.onclick = fn;
}

// ------------------------------------------------------------------ the lobby
function drawLobby(l, isHost) {
  $("#roomCode").textContent = l.code;
  const link = `${location.origin}${location.pathname}?room=${l.code}`;
  $("#roomLink").value = link;
  const me = token();
  const list = $("#seatList");
  list.innerHTML = "";
  l.seats.forEach((s, i) => {
    const li = el("li", "seat" + (s.token === me ? " me" : ""));
    const who = s.kind === "person"
      ? `<span class="who">${esc(s.name)}</span>${s.host ? `<span class="tag">host</span>` : ""}${s.token === me ? `<span class="tag you">you</span>` : ""}`
      : `<span class="who cpu">${esc(s.name)}</span><span class="tag cpu">computer</span>`;
    li.innerHTML = `<span class="num">${i + 1}</span>${who}<span class="spacer"></span>`;
    if (isHost) {
      const up = el("button", "ghost icon", "▲"); up.title = "Play earlier"; up.disabled = i === 0; up.onclick = () => host.move(i, -1);
      const dn = el("button", "ghost icon", "▼"); dn.title = "Play later"; dn.disabled = i === l.seats.length - 1; dn.onclick = () => host.move(i, 1);
      li.append(up, dn);
      if (!s.host) { const x = el("button", "ghost icon", "✕"); x.title = s.kind === "person" ? `Take ${s.name} off the table` : "Remove"; x.onclick = () => host.remove(i); li.append(x); }
      if (s.kind !== "person") {
        const sel = el("select", "kindpick");
        for (const k of CPU_KINDS) { const o = el("option", "", `${k.name}: ${k.about}`); o.value = k.name; if (s.kind === k.kind) o.selected = true; sel.append(o); }
        sel.onchange = () => host.setCpu(i, sel.value);
        li.append(sel);
      }
    }
    list.append(li);
  });
  const n = l.seats.length;
  $("#seatTools").classList.toggle("hidden", !isHost);
  $("#addCpu").disabled = n >= 6;
  $("#addCpu").onclick = () => host.addCpu("Greedy");
  $("#seatCount").textContent = n < 3 ? `${3 - n} more needed (3 to 6 players)` : n === 6 ? "the table is full" : `${n} players`;
  drawOrder(l.seats, me);

  // stakes
  const st = l.stakes || { amount: 0, unit: "" };
  $("#stakesEdit").classList.toggle("hidden", !isHost);
  if (isHost && document.activeElement !== $("#stakeAmt") && document.activeElement !== $("#stakeUnit")) {
    $("#stakeAmt").value = st.amount || ""; $("#stakeUnit").value = st.unit || "";
  }
  $("#stakesText").textContent = st.amount
    ? `Each point is worth ${fmtMoney(st)}: a 7-point win pays ${fmtMoney({ ...st, amount: st.amount * 7 })} from each loser.`
    : (isHost ? "Leave it empty to play for points." : "Playing for points.");

  // the foot
  $("#startBtn").classList.toggle("hidden", !isHost);
  $("#startBtn").disabled = n < 3;
  const hostName = (l.seats.find(s => s.host) || {}).name || "the host";
  $("#lobbyMsg").textContent = isHost
    ? (n < 3 ? "Wait for family to join, or add computer players." : "Deal when everyone's here.")
    : `Waiting for ${hostName} to deal…`;
  $("#lobbyLeave").textContent = isHost ? "Close room" : "Leave";
}
function fmtMoney(st) {
  const num = (+st.amount).toLocaleString(), u = st.unit || "";
  return /^[A-Za-z]/.test(u) ? `${num} ${u}` : `${u}${num}`;
}
// the seats around a circle as they will sit, you at the bottom, arrows the way play goes
function drawOrder(seats, me) {
  const n = seats.length, svg = $("#orderDiagram");
  if (!n) { svg.innerHTML = ""; return; }
  const mine = Math.max(0, seats.findIndex(s => s.token === me));
  const cx = 110, cy = 110, r = 72;
  const at = (k) => { const t = (90 - ((k - mine + n) % n) * 360 / n) * Math.PI / 180; return [cx + r * Math.cos(t), cy + r * Math.sin(t), t]; };
  let out = `<ellipse cx="${cx}" cy="${cy}" rx="${r}" ry="${r}" class="ring"/>`;
  for (let k = 0; k < n; k++) {
    // an arrow along the circle from seat k to seat k+1
    const [, , t0] = at(k);
    const span = 2 * Math.PI / n;
    const a0 = t0 - span * 0.28, a1 = t0 - span * 0.72;
    const p0 = [cx + r * Math.cos(a0), cy + r * Math.sin(a0)], p1 = [cx + r * Math.cos(a1), cy + r * Math.sin(a1)];
    const ang = Math.atan2(-Math.cos(a1), Math.sin(a1)) * 180 / Math.PI;
    if (n > 1) out += `<path class="arc" d="M ${p0[0].toFixed(1)} ${p0[1].toFixed(1)} A ${r} ${r} 0 0 0 ${p1[0].toFixed(1)} ${p1[1].toFixed(1)}"/>` +
      `<path class="head" d="M -7 -5 L 5 0 L -7 5 Z" transform="translate(${p1[0].toFixed(1)} ${p1[1].toFixed(1)}) rotate(${ang.toFixed(1)})"/>`;
  }
  seats.forEach((s, k) => {
    const [x, y] = at(k);
    const label = s.token === me ? "You" : s.name;
    out += `<g class="seatdot ${s.kind === "person" ? "person" : "cpu"}${s.token === me ? " me" : ""}"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="15"/>` +
      `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}">${k + 1}</text>` +
      `<text class="nm" x="${x.toFixed(1)}" y="${(y + (y > cy + 10 ? 30 : -21)).toFixed(1)}">${esc(label.length > 9 ? label.slice(0, 8) + "…" : label)}</text></g>`;
  });
  svg.innerHTML = out;
  const names = seats.map(s => (s.token === me ? "you" : s.name));
  $("#orderText").innerHTML = `Play goes <b>counterclockwise</b> (to the right): ${names.map(esc).join(" → ")} → ${esc(names[0])}. ` +
    "The first dealer is picked at random; after that the winner deals.";
}

$("#copyLink").onclick = async () => {
  const inp = $("#roomLink");
  try { await navigator.clipboard.writeText(inp.value); $("#copyLink").textContent = "Copied"; }
  catch { inp.select(); document.execCommand("copy"); $("#copyLink").textContent = "Copied"; }
  setTimeout(() => $("#copyLink").textContent = "Copy", 1500);
};
for (const id of ["#stakeAmt", "#stakeUnit"]) $(id).oninput = () => host && host.setStakes($("#stakeAmt").value, $("#stakeUnit").value);
$("#lobbyLeave").onclick = () => {
  if (host && host.seats.some(s => s.kind === "person" && !s.host) && !confirm("Close the room? Everyone in it is sent back.")) return;
  home();
};
$("#startBtn").onclick = () => {
  if (!host) return;
  unlock();
  const be = host.start();
  host.onGameChange = null;
  showScreen("#table-ui");
  menuButton("Lobby", () => {
    if (!confirm("End this game for everyone and go back to the lobby?")) return;
    host.endGame();
    showScreen("#lobby");
    drawLobby(host.lobby(), true);
  });
  const code = host.code;
  startTable(be, {
    code, newGame: false,
    cover: (relSeat) => { const n = host.core.n; host.core.cover((relSeat + be.seat) % n); },
    onEnded: () => {},
  });
};
addEventListener("beforeunload", (e) => { if (host && host.core && !host.core.ended) { e.preventDefault(); e.returnValue = ""; } });

// ------------------------------------------------------------------ start
const backendKind = document.querySelector('meta[name="gs-backend"]').content;
if (backendKind === "server") {
  showScreen("#table-ui");
  startTable(new ServerBackend(), {});
} else {
  $("#myName").value = localStorage.getItem("gs-name") || "";
  const code = cleanCode(new URLSearchParams(location.search).get("room"));
  showScreen("#home");
  if (code.length === 4) {
    $("#joinCode").value = code;
    $("#homeMsg").textContent = `You're invited to room ${code}. Type your name and press Join.`;
    if (myName()) $("#joinBtn").focus(); else $("#myName").focus();
  }
}
