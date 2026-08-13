const { Client } = require('discord.js-selfbot-v13');
const http = require('http');

const TOKEN = process.env.DISCORD_TOKEN || '';
const GUILD_ID = process.env.GUILD_ID || '';
const CHANNEL_ID = process.env.CHANNEL_ID || '';
const PORT = process.env.PORT || 8080;

if (!TOKEN || !GUILD_ID || !CHANNEL_ID) {
    console.error('[VOICE] Missing env vars');
    process.exit(1);
}

const client = new Client({
    checkUpdate: false,
    ws: {
        properties: {
            $os: 'Windows',
            $browser: 'Discord Client',
            $device: 'Desktop',
            $referrer: '',
            $referring_domain: ''
        }
    }
});

let voiceConnection = null;
let reconnectTimer = null;
let reconnectAttempts = 0;
const MAX_RECONNECT = 50;

async function joinVoice() {
    try {
        const guild = client.guilds.cache.get(GUILD_ID);
        if (!guild) {
            console.error(`[VOICE] Guild ${GUILD_ID} not found, fetching...`);
            const fetched = await client.guilds.fetch(GUILD_ID).catch(e => null);
            if (!fetched) return false;
        }
        
        const g = client.guilds.cache.get(GUILD_ID);
        const channel = await g.channels.fetch(CHANNEL_ID).catch(e => null);
        
        if (!channel || !channel.isVoice()) return false;

        console.log(`[VOICE] Joining: ${g.name} -> ${channel.name}`);

        voiceConnection = await client.voice.joinChannel(channel, {
            selfDeaf: true,
            selfMute: false,
            selfVideo: false
        });

        reconnectAttempts = 0;

        voiceConnection.on('ready', () => {
            console.log('[VOICE] ✅ Voice connection READY — 24/7 mode active');
        });

        voiceConnection.on('disconnect', () => {
            voiceConnection = null;
            scheduleReconnect();
        });

        return true;
    } catch (e) {
        console.error(`[VOICE] Join error: ${e.message}`);
        voiceConnection = null;
        scheduleReconnect();
        return false;
    }
}

function scheduleReconnect() {
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectAttempts++;
    const delay = Math.min(5000 * reconnectAttempts, 30000);
    if (reconnectAttempts > MAX_RECONNECT) {
        reconnectAttempts = 0;
        reconnectTimer = setTimeout(() => joinVoice(), 300000);
        return;
    }
    reconnectTimer = setTimeout(() => joinVoice(), delay);
}

client.on('ready', async () => {
    console.log(`[VOICE] Logged in: ${client.user.tag}`);
    await joinVoice();
});

client.on('voiceStateUpdate', (oldState, newState) => {
    if (newState.id !== client.user?.id) return;
    if (!newState.channelId) {
        voiceConnection = null;
        scheduleReconnect();
    }
});

const server = http.createServer((req, res) => {
    if (req.url === '/health') {
        res.writeHead(voiceConnection?.ready ? 200 : 503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: voiceConnection?.ready ? 'alive' : 'reconnecting' }));
    } else {
        res.writeHead(200);
        res.end('OK');
    }
});
server.listen(PORT, () => console.log(`[HTTP] Port ${PORT}`));

const APP_URL = process.env.APP_URL; 
if (APP_URL) {
    setInterval(() => {
        const url = APP_URL.startsWith('http') ? APP_URL : `https://${APP_URL}`;
        http.get(`${url}/health`, () => {}).on('error', () => {});
    }, 14 * 60 * 1000);
}

client.login(TOKEN).catch(() => process.exit(1));