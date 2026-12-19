// بوت الديسكورد - يقرأ نفس المحتوى اللي تعدله من لوحة التحكم
// ويحدّث قائمة المدراء تلقائياً حسب الرولات (رتب الهلال الأحمر)
const {
  Client, GatewayIntentBits, EmbedBuilder, REST, Routes, SlashCommandBuilder
} = require('discord.js');
const db = require('./db');

const GOLD = 0xe6b45a;
let client = null;
let timer = null;

const commands = [
  new SlashCommandBuilder().setName('مهام').setDescription('عرض مهام الهلال الأحمر'),
  new SlashCommandBuilder().setName('أعضاء').setDescription('عرض أعضاء الهلال الأحمر حسب الخانات والرتب'),
  new SlashCommandBuilder().setName('مفهوم').setDescription('التعريف بالهلال الأحمر'),
  new SlashCommandBuilder().setName('الموقع').setDescription('رابط موقع الهلال الأحمر')
].map(c => c.toJSON());

// يقرأ أعضاء السيرفر ويحفظ كل عضو تحت أعلى رتبة معه
async function syncRoster() {
  const { GUILD_ID } = process.env;
  if (!client || !client.isReady()) throw new Error('البوت غير متصل');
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

// إرسال لوق لروم الديسكورد (الروم يتحدد من لوحة التحكم بالأيدي)
// strict=true: يرمي الخطأ (للرسالة التجريبية)، وإلا يطبعه فقط
async function sendLog({ title, description, fields = [], color = GOLD }, strict = false) {
  try {
    const channelId = (db.get().logChannelId || '').trim();
    if (!channelId) { if (strict) throw new Error('ما حطيت أيدي روم اللوق'); return; }
    if (!client || !client.isReady()) throw new Error('البوت غير متصل، تأكد من BOT_TOKEN');
    const ch = await client.channels.fetch(channelId).catch(() => null);
    if (!ch || !ch.isTextBased()) throw new Error('ما لقيت الروم، تأكد من الأيدي ومن إن البوت داخل السيرفر ويشوف الروم');
    const embed = new EmbedBuilder().setColor(color).setTitle(title).setTimestamp();
    if (description) embed.setDescription(description);
    if (fields.length) embed.addFields(fields.map(f => ({ name: f.name, value: String(f.value || '-').slice(0, 1000), inline: f.inline !== false })));
    await ch.send({ embeds: [embed] });
  } catch (e) {
    console.error('[log]', e.message);
    if (strict) throw e;
  }
}

// جلب اسم وصورة أي عضو بالأيدي (يفضّل بيانات السيرفر، وإلا حساب الديسكورد العام)
const userCache = new Map();
async function resolveUser(id) {
  if (!/^\d{17,20}$/.test(id || '')) throw new Error('الأيدي غير صحيح');
  const hit = userCache.get(id);
  if (hit && Date.now() - hit.t < 10 * 60 * 1000) return hit.v;
  if (!client || !client.isReady()) throw new Error('البوت غير متصل، تأكد من BOT_TOKEN');
  let v;
  try {
    if (!process.env.GUILD_ID) throw new Error('no guild');
    const guild = await client.guilds.fetch(process.env.GUILD_ID);
    const m = await guild.members.fetch(id);
    v = { name: m.displayName, avatar: m.displayAvatarURL({ extension: 'png', size: 256 }) };
  } catch {
    try {
      const u = await client.users.fetch(id);
      v = { name: u.globalName || u.username, avatar: u.displayAvatarURL({ extension: 'png', size: 256 }) };
    } catch {
      throw new Error('ما لقيت مستخدم بهذا الأيدي');
    }
  }
  userCache.set(id, { t: Date.now(), v });
  return v;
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

  client.once('ready', async () => {
    const rest = new REST({ version: '10' }).setToken(BOT_TOKEN);
    const route = GUILD_ID
      ? Routes.applicationGuildCommands(DISCORD_CLIENT_ID, GUILD_ID)
      : Routes.applicationCommands(DISCORD_CLIENT_ID);
    await rest.put(route, { body: commands });
    console.log(`[bot] جاهز: ${client.user.tag}`);
    syncRoster().catch(e => console.error('[roster]', e.message));
    setInterval(() => syncRoster().catch(() => {}), 10 * 60 * 1000);
  });

  // أي تغيير في رولات الأعضاء يحدّث الموقع تلقائياً
  client.on('guildMemberUpdate', scheduleSync);
  client.on('guildMemberRemove', scheduleSync);

  client.on('interactionCreate', async i => {
    if (!i.isChatInputCommand()) return;
    const c = db.get();
    const embed = new EmbedBuilder().setColor(GOLD).setFooter({ text: c.site.name });

    if (i.commandName === 'مهام') {
      embed.setTitle('مهام ' + c.site.name)
        .setDescription(c.tasks.map(t => `${t.icon} **${t.title}**\n${t.desc}`).join('\n\n') || 'لا توجد مهام.');
    } else if (i.commandName === 'أعضاء') {
      const lines = c.managers.map(m => `**${(m.group || '').trim() || 'الإدارة العليا'} - ${m.rank}**: ${m.discordId ? `<@${m.discordId}>` : m.name}`);
      const roster = db.getRoster();
      for (const r of c.ranks || []) {
        const list = roster.filter(m => m.rank === r.name);
        if (list.length) lines.push(`\n**${r.name}**: ${list.map(m => `<@${m.id}>`).join(' ')}`);
      }
      embed.setTitle((c.site.membersTitle || 'أعضاء الهلال')).setDescription(lines.join('\n').slice(0, 4000) || 'لا يوجد أعضاء.');
    } else if (i.commandName === 'مفهوم') {
      embed.setTitle(c.concept.title).setDescription(c.concept.text);
    } else if (i.commandName === 'الموقع') {
      embed.setTitle(c.site.name).setDescription(SITE_URL);
    }
    await i.reply({ embeds: [embed] });
  });

  client.login(BOT_TOKEN).catch(e => console.error('[bot]', e.message));
}

module.exports = { startBot, syncRoster, resolveUser, sendLog };
