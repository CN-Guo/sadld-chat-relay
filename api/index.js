const CONFIG = {
    apiKey: process.env.API_KEY || '',  // 在 Vercel Dashboard → Settings → Environment Variables 里设置 API_KEY
    maxMessages: 100,
    maxAgeSeconds: 3600,
};

let messages = [];
let playerLists = {};

function parseQueryString(str) {
    const params = {};
    if (!str) return params;
    const pairs = str.split('&');
    for (let i = 0; i < pairs.length; i++) {
        const kv = pairs[i].split('=');
        if (kv.length === 2) {
            params[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1].replace(/\+/g, ' '));
        }
    }
    return params;
}

function checkAuth(query) {
    if (CONFIG.apiKey && CONFIG.apiKey !== '') {
        const providedKey = query.key || '';
        if (providedKey !== CONFIG.apiKey) {
            return false;
        }
    }
    return true;
}

export default function handler(req, res) {
    try {
        const method = req.method || 'GET';
        const query = req.query || {};
        const action = query.action || '';

        // 密钥验证
        if (!checkAuth(query)) {
            return res.status(403).json({ success: false, error: 'Forbidden' });
        }

        // 清理过期消息
        cleanupMessages();
        // 清理过期玩家列表
        cleanupPlayerLists();

        if (action === 'send' && method === 'POST') {
            return handleSend(req, res);
        }

        if (action === 'poll') {
            return handlePoll(query, res);
        }

        if (action === 'update_players' && method === 'POST') {
            return handleUpdatePlayers(req, res);
        }

        // 默认显示网页面板
        return handleWebPanel(query, res);
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
}

function handleSend(req, res) {
    try {
        const msg = req.body;
        if (!msg || (msg.type !== 'chat' && msg.type !== 'say')) {
            return res.status(400).json({ success: false, error: 'Invalid message' });
        }
        msg.timestamp = Math.floor(Date.now() / 1000);
        addMessage(msg);
        res.status(200).json({ success: true });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
}

function handlePoll(query, res) {
    const since = parseInt(query.since || '0');
    const newMessages = messages.filter(function (m) {
        return m.timestamp > since;
    });
    res.status(200).json({ success: true, messages: newMessages });
}

function handleUpdatePlayers(req, res) {
    try {
        const data = req.body;
        if (!data || !data.serverName || !data.players) {
            return res.status(400).json({ success: false, error: 'Invalid data' });
        }
        playerLists[data.serverName] = {
            serverName: data.serverName,
            players: data.players,
            timestamp: Math.floor(Date.now() / 1000),
        };
        // 返回所有服务器的玩家列表
        res.status(200).json({ success: true, servers: playerLists });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
}

function handleWebPanel(query, res) {
    const passwordParam = CONFIG.apiKey ? '&key=' + encodeURIComponent(CONFIG.apiKey) : '';
    const pollUrl = '/api/?action=poll&since=0' + passwordParam;
    const sendUrl = '/api/?action=send' + passwordParam;

    const html = '<!DOCTYPE html>\n' +
'<html>\n' +
'<head>\n' +
'    <meta charset="UTF-8">\n' +
'    <title>SADLDCluster 聊天中转</title>\n' +
'    <style>\n' +
'        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; max-width: 800px; margin: 40px auto; padding: 0 20px; background: #f5f5f5; }\n' +
'        h1 { color: #333; border-bottom: 2px solid #4a90d9; padding-bottom: 10px; }\n' +
'        h2 { color: #555; margin-top: 30px; }\n' +
'        .card { background: white; border-radius: 8px; padding: 20px; margin-bottom: 20px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); }\n' +
'        form { display: flex; flex-direction: column; gap: 10px; }\n' +
'        label { font-weight: 600; color: #444; }\n' +
'        input, textarea { padding: 8px 12px; border: 1px solid #ddd; border-radius: 4px; font-size: 14px; }\n' +
'        textarea { resize: vertical; min-height: 60px; }\n' +
'        button { background: #4a90d9; color: white; border: none; padding: 10px 20px; border-radius: 4px; cursor: pointer; font-size: 14px; font-weight: 600; }\n' +
'        button:hover { background: #3a7bc8; }\n' +
'        .msg-list { max-height: 400px; overflow-y: auto; }\n' +
'        .msg-item { padding: 8px 12px; border-bottom: 1px solid #eee; }\n' +
'        .msg-item:last-child { border-bottom: none; }\n' +
'        .msg-meta { font-size: 12px; color: #888; }\n' +
'        .msg-body { margin-top: 4px; }\n' +
'        .badge { display: inline-block; padding: 2px 8px; border-radius: 3px; font-size: 12px; font-weight: 600; }\n' +
'        .badge-server { background: #e8f4fd; color: #2a7fff; }\n' +
'        .badge-player { background: #f0f0f0; color: #555; margin-left: 8px; }\n' +
'        .empty { color: #999; text-align: center; padding: 20px; }\n' +
'        .status { padding: 4px 10px; border-radius: 4px; font-size: 13px; }\n' +
'        .status-locked { background: #e8f5e9; color: #2e7d32; }\n' +
'    </style>\n' +
'</head>\n' +
'<body>\n' +
'    <h1>SADLDCluster 聊天中转</h1>\n' +
'    <div>' + (CONFIG.apiKey ? '<span class="status status-locked">API 鉴权已启用</span>' : '<span class="status" style="background:#fff3e0;color:#e65100">API 鉴权未启用</span>') + '</div>\n' +
'    <div class="card">\n' +
'        <h2>发送测试消息</h2>\n' +
'        <form id="sendForm">\n' +
'            <label>消息类型</label>\n' +
'            <select id="msgType" style="padding:8px 12px;border:1px solid #ddd;border-radius:4px;font-size:14px;">\n' +
'                <option value="chat">chat (玩家聊天)</option>\n' +
'                <option value="say">say (控制台广播)</option>\n' +
'            </select>\n' +
'            <label>服务器名</label>\n' +
'            <input type="text" id="serverName" value="机房">\n' +
'            <label>发送者名</label>\n' +
'            <input type="text" id="playerName" value="Admin">\n' +
'            <label>消息内容</label>\n' +
'            <textarea id="messageContent" placeholder="输入消息内容..."></textarea>\n' +
'            <button type="submit">发送消息</button>\n' +
'        </form>\n' +
'    </div>\n' +
'    <div class="card">\n' +
'        <h2>消息队列</h2>\n' +
'        <div class="msg-list" id="msgList"><div class="empty">加载中...</div></div>\n' +
'    </div>\n' +
'    <script>\n' +
'        function escapeHtml(s) { return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }\n' +
'        async function loadMessages() {\n' +
'            try {\n' +
'                var resp = await fetch("' + pollUrl + '");\n' +
'                var data = await resp.json();\n' +
'                var list = document.getElementById("msgList");\n' +
'                if (data.messages && data.messages.length > 0) {\n' +
'                    var html = "";\n' +
'                    var msgs = data.messages.slice().reverse();\n' +
'                    for (var i = 0; i < msgs.length; i++) {\n' +
'                        var m = msgs[i];\n' +
'                        var t = m.timestamp ? new Date(m.timestamp * 1000).toLocaleString("zh-CN") : "";\n' +
'                        var typeLabel = m.type === "say" ? \'<span class="badge" style="background:#fff3e0;color:#e65100">say</span>\' : \'\';\n' +
'                        html += "<div class=\'msg-item\'><div class=\'msg-meta\'>" +\n' +
'                            typeLabel +\n' +
'                            "<span class=\'badge badge-server\'>" + escapeHtml(m.serverName || "unknown") + "</span>" +\n' +
'                            "<span class=\'badge badge-player\'>" + escapeHtml(m.playerName || "unknown") + "</span> " + t +\n' +
'                            "</div><div class=\'msg-body\'>" + escapeHtml(m.message || "") + "</div></div>";\n' +
'                    }\n' +
'                    list.innerHTML = html;\n' +
'                } else {\n' +
'                    list.innerHTML = "<div class=\'empty\'>暂无消息</div>";\n' +
'                }\n' +
'            } catch(e) { console.error(e); }\n' +
'        }\n' +
'        document.getElementById("sendForm").addEventListener("submit", async function(e) {\n' +
'            e.preventDefault();\n' +
'            var msgType = document.getElementById("msgType").value;\n' +
'            var serverName = document.getElementById("serverName").value;\n' +
'            var playerName = document.getElementById("playerName").value;\n' +
'            var message = document.getElementById("messageContent").value;\n' +
'            if (!message) return;\n' +
'            try {\n' +
'                var resp = await fetch("' + sendUrl + '", {\n' +
'                    method: "POST",\n' +
'                    headers: { "Content-Type": "application/json" },\n' +
'                    body: JSON.stringify({ type: msgType, serverName: serverName, playerName: playerName, message: message })\n' +
'                });\n' +
'                if (resp.ok) {\n' +
'                    document.getElementById("messageContent").value = "";\n' +
'                    setTimeout(loadMessages, 500);\n' +
'                } else {\n' +
'                    alert("发送失败: " + resp.status);\n' +
'                }\n' +
'            } catch(e) { alert("发送失败: " + e.message); }\n' +
'        });\n' +
'        loadMessages();\n' +
'        setInterval(loadMessages, 5000);\n' +
'    </script>\n' +
'</body>\n' +
'</html>';

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.status(200).send(html);
}

function addMessage(msg) {
    messages.push(msg);
    cleanupMessages();
}

function cleanupMessages() {
    const cutoff = Math.floor(Date.now() / 1000) - CONFIG.maxAgeSeconds;
    messages = messages.filter(function (m) { return m.timestamp > cutoff; });
    if (messages.length > CONFIG.maxMessages) {
        messages = messages.slice(-CONFIG.maxMessages);
    }
}

function cleanupPlayerLists() {
    const cutoff = Math.floor(Date.now() / 1000) - 120; // 2 分钟过期
    for (var key in playerLists) {
        if (playerLists[key].timestamp < cutoff) {
            delete playerLists[key];
        }
    }
}
