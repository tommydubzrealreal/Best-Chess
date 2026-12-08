(() => {
  const socket = io();
  const $ = id => document.getElementById(id);
  const lobby = $("lobby"), gameView = $("game"), board = $("board");
  const glyphs = { wk:"♔", wq:"♕", wr:"♖", wb:"♗", wn:"♘", wp:"♙", bk:"♚", bq:"♛", br:"♜", bb:"♝", bn:"♞", bp:"♟︎" };
  let roomCode = null, myColor = null, chess = new Chess(), selected = null, targets = [], lastMove = null, latestState = null;

  function showError(id, message) { $(id).textContent = message || ""; }
  function enterRoom(result) {
    roomCode = result.code; myColor = result.color; latestState = result.state;
    lobby.classList.add("hidden"); gameView.classList.remove("hidden");
    $("room-label").textContent = roomCode;
    $("my-color").textContent = myColor.toUpperCase();
    update(result.state);
  }
  $("create").onclick = () => {
    showError("lobby-error", "");
    socket.emit("createRoom", {}, result => result && result.ok ? enterRoom(result) : showError("lobby-error", result?.error || "Could not create room."));
  };
  $("join").onclick = () => {
    showError("lobby-error", "");
    const code = $("room-code").value.trim().toUpperCase();
    if (!code) return showError("lobby-error", "Enter a room code.");
    socket.emit("joinRoom", { code }, result => result && result.ok ? enterRoom(result) : showError("lobby-error", result?.error || "Could not join room."));
  };
  $("room-code").addEventListener("input", e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""); });
  $("copy-code").onclick = async () => {
    try { await navigator.clipboard.writeText(roomCode); $("copy-code").textContent = "Copied!"; }
    catch { $("copy-code").textContent = roomCode; }
    setTimeout(() => $("copy-code").textContent = "Copy code", 1600);
  };
  $("leave").onclick = () => {
    socket.disconnect();
    location.reload();
  };
  $("restart").onclick = () => {
    showError("game-error", "");
    socket.emit("restart", result => { if (!result?.ok) showError("game-error", result?.error || "Could not restart."); });
  };
  socket.on("state", state => {
    if (roomCode && state.code === roomCode) update(state);
  });
  socket.on("connect_error", () => showError("lobby-error", "Could not connect to the server. Refresh and try again."));

  function update(state) {
    latestState = state;
    chess.load(state.fen);
    selected = null; targets = [];
    $("status").textContent = state.status;
    const myTurn = (state.turn === "w" && myColor === "white") || (state.turn === "b" && myColor === "black");
    $("turn-help").textContent = myTurn ? "It's your turn. Choose a piece." : "Waiting for your opponent's move.";
    $("white-player").textContent = state.players.white === "connected" ? (myColor === "white" ? "You" : "Connected") : "Disconnected";
    $("black-player").textContent = state.players.black === "connected" ? (myColor === "black" ? "You" : "Connected") : "Waiting for opponent";
    renderBoard();
    renderHistory(state.history || []);
  }

  function renderBoard() {
    board.innerHTML = "";
    const rows = chess.board();
    for (let r=0; r<8; r++) for (let c=0; c<8; c++) {
      const file = "abcdefgh"[c], rank = 8-r, name = file+rank, piece = rows[r][c];
      const b = document.createElement("button");
      b.type = "button";
      b.className = "square " + ((r+c)%2===0 ? "light" : "dark");
      if (piece) {
        b.classList.add(piece.color === "w" ? "white-piece" : "black-piece");
        const span = document.createElement("span"); span.className = "piece"; span.textContent = glyphs[piece.color+piece.type]; b.appendChild(span);
      }
      if (selected === name) b.classList.add("selected");
      if (lastMove && (lastMove.from === name || lastMove.to === name)) b.classList.add("last-move");
      if (targets.includes(name)) b.classList.add("legal", piece ? "capture" : "quiet");
      if (c===0) { const x=document.createElement("span");x.className="coord";x.textContent=rank;b.appendChild(x); }
      if (r===7) { const x=document.createElement("span");x.className="coord";x.style.left="auto";x.style.right="4px";x.style.top="auto";x.style.bottom="3px";x.textContent=file;b.appendChild(x); }
      b.onclick = () => clickSquare(name);
      board.appendChild(b);
    }
  }

  function clickSquare(square) {
    if (!latestState || chess.game_over()) return;
    const myTurn = (chess.turn() === "w" && myColor === "white") || (chess.turn() === "b" && myColor === "black");
    if (!myTurn) return;
    const piece = chess.get(square);
    if (selected) {
      const candidate = chess.moves({ square:selected, verbose:true }).find(m => m.to === square);
      if (candidate) {
        showError("game-error", "");
        socket.emit("move", { from:selected, to:square, promotion:"q" }, result => {
          if (!result?.ok) showError("game-error", result?.error || "Move failed.");
        });
        selected = null; targets = []; return;
      }
    }
    if (piece && piece.color === chess.turn()) {
      selected = square;
      targets = chess.moves({ square, verbose:true }).map(m => m.to);
    } else { selected = null; targets = []; }
    renderBoard();
  }

  function renderHistory(history) {
    $("move-count").textContent = history.length + (history.length === 1 ? " move" : " moves");
    const list = $("move-list"); list.innerHTML = "";
    if (!history.length) { const li=document.createElement("li");li.className="empty";li.textContent="Moves will appear here.";list.appendChild(li);return; }
    for (let i=0;i<history.length;i+=2) {
      const li=document.createElement("li");
      li.textContent=(Math.floor(i/2)+1)+". "+history[i]+(history[i+1] ? "   "+history[i+1] : "");
      list.appendChild(li);
    }
    list.scrollTop=list.scrollHeight;
  }
})();
