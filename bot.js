// بوت الديسكورد - يقرأ نفس المحتوى اللي تعدله من لوحة التحكم
// ويحدّث قائمة المدراء تلقائياً حسب الرولات (رتب الهلال الأحمر)
const {
  Client, Events, GatewayIntentBits, EmbedBuilder, REST, Routes, SlashCommandBuilder
} = require('discord.js');
const db = require('./db');

const GOLD = 0xe6b45a;
let client = null;
let timer = null;

const commands = [
  new SlashCommandBuilder().setName('مهام').setDescription('عرض مهام الهلال الأحمر'),
  new SlashCommandBuilder().setName('أعضاء').setDescription('عرض أعضاء الهلال الأحمر حسب الرتب'),
  new SlashCommandBuilder().setName('مفهوم').setDescription('التعريف بالهلال الأحمر'),
  new SlashCommandBuilder().setName('الموقع').setDescription('رابط موقع الهلال الأحمر')
].map(c => c.toJSON());

const validId = id => /^\d{15,25}$/.test(id || '');

// يجيب اسم وصورة أي حساب بالأيدي (من السيرفر أولاً ثم من ديسكورد مباشرة)
async function lookupUser(id) {
  if (!client || !client.isReady()) throw new Error('البوت غير متصل');
  if (!validId(id)) return null;
  const { GUILD_ID } = process.env;
  if (GUILD_ID) {
    try {
      const g = await client.guilds.fetch(GUILD_ID);
      const m = g.members.cache.get(id) || await g.members.fetch(id);
      return { name: m.displayName, avatar: m.displayAvatarURL({ extension: 'png', size: 128 }) };
    } catch { /* مو في السيرفر - نكمل */ }
  }
  try {
    const u = await client.users.fetch(id, { force: true });
    return { name: u.globalName || u.username, avatar: u.displayAvatarURL({ extension: 'png', size: 128 }) };
  } catch { return null; }
}

// يحدّث بيانات الأشخاص اللي مضاف لهم أيدي في لوحة التحكم
async function syncProfiles() {
  const ids = [...new Set((db.get().managers || []).map(m => String(m.discordId || '').trim()).filter(validId))];
  const old = db.getProfiles();
  const profiles = {};
  for (const id of ids) {
    const p = await lookupUser(id).catch(() => null);
    if (p) profiles[id] = p; else if (old[id]) profiles[id] = old[id]; // لو فشل نبقي القديم
  }
  db.setProfiles(profiles);
  return ids.length;
}

// يقرأ أعضاء السيرفر ويحفظ كل عضو تحت أعلى رتبة معه
async function syncRoster() {
  const { GUILD_ID } = process.env;
  if (!client || !client.isReady()) throw new Error('البوت غير متصل');
  await syncProfiles();
  if (!GUILD_ID) throw new Error('GUILD_ID غير موجود في ملف .env');

  const ranks = (db.get().ranks || []).filter(r => r.name && r.roleId);
  const guild = await client.guilds.fetch(GUILD_ID);
  const members = await guild.members.fetch();

  const roster = [];
  members.forEach(m => {
    if (m.user.bot) return;
    const rank = ranks.find(r => m.roles.cache.has(r.roleId)); // الأعلى في القائمة يتقدم
    if (!rank) return;
    roster.push({
      id: m.id,
      name: m.displayName,
      avatar: m.displayAvatarURL({ extension: 'png', size: 128 }),
      rank: rank.name,
      idx: ranks.indexOf(rank)
    });
  });
  roster.sort((a, b) => a.idx - b.idx || a.name.localeCompare(b.name, 'ar'));
  db.setRoster(roster.map(({ idx, ...r }) => r));
  console.log(`[roster] تمت المزامنة: ${roster.length} عضو`);
  return roster.length;
}

// مزامنة بعد 3 ثواني من آخر تغيير (عشان ما نكرر الطلبات)
function scheduleSync() {
  clearTimeout(timer);
  timer = setTimeout(() => syncRoster().catch(e => console.error('[roster]', e.message)), 3000);
}

function startBot() {
  const { BOT_TOKEN, DISCORD_CLIENT_ID, GUILD_ID, SITE_URL = 'http://localhost:3000' } = process.env;
  if (!BOT_TOKEN) {
    console.log('[bot] BOT_TOKEN غير موجود - البوت متوقف');
    return;
  }

  // GuildMembers = Server Members Intent (فعّله من Developer Portal > Bot)
  client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] });

  client.once(Events.ClientReady || 'ready', async () => {
    const rest = new REST({ version: '10' }).setToken(BOT_TOKEN);
    const route = GUILD_ID
      ? Routes.applicationGuildCommands(DISCORD_CLIENT_ID, GUILD_ID)
      : Routes.applicationCommands(DISCORD_CLIENT_ID);
    try { await rest.put(route, { body: commands }); }
    catch (e) { console.error('[bot] فشل تسجيل الأوامر:', e.message); }
    console.log(`[bot] جاهز: ${client.user.tag}`);
    syncRoster().catch(e => console.error('[roster]', e.message));
    setInterval(() => syncRoster().catch(e => console.error('[roster]', e.message)), 10 * 60 * 1000);
  });

  // أي تغيير في رولات الأعضاء يحدّث الموقع تلقائياً
  client.on('guildMemberUpdate', scheduleSync);
  client.on('guildMemberRemove', scheduleSync);
client.on('userUpdate', scheduleSync); // تغيير الاسم أو الصورة

  client.on('interactionCreate', async i => {
    if (!i.isChatInputCommand()) return;
    const c = db.get();
    const embed = new EmbedBuilder().setColor(GOLD).setFooter({ text: c.site.name });

    if (i.commandName === 'مهام') {
      embed.setTitle('مهام ' + c.site.name)
        .setDescription(c.tasks.map(t => `${t.icon} **${t.title}**\n${t.desc}`).join('\n\n').slice(0, 4000) || 'لا توجد مهام.');
    } else if (i.commandName === 'أعضاء') {
      const lines = c.managers.map(m => `**${m.rank || 'عضو'}**: ${m.discordId ? `<@${m.discordId}>` : m.name}`);
      const roster = db.getRoster();
      for (const r of c.ranks || []) {
        const list = roster.filter(m => m.rank === r.name);
        if (list.length) lines.push(`\n**${r.name}**: ${list.map(m => `<@${m.id}>`).join(' ')}`);
      }
      embed.setTitle((c.site.membersTitle || 'أعضاء ' + c.site.name)).setDescription(lines.join('\n').slice(0, 4000) || 'لا يوجد مدراء.');
    } else if (i.commandName === 'مفهوم') {
      embed.setTitle(c.concept.title).setDescription(c.concept.text);
    } else if (i.commandName === 'الموقع') {
      embed.setTitle(c.site.name).setDescription(SITE_URL);
    }
    await i.reply({ embeds: [embed] });
  });

  client.login(BOT_TOKEN).catch(e => console.error('[bot]', e.message));
}

module.exports = { startBot, syncRoster, lookupUser };
