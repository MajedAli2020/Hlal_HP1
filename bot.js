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
  new SlashCommandBuilder().setName('مدراء').setDescription('عرض مدراء وأعضاء الهلال الأحمر حسب الرتب'),
  new SlashCommandBuilder().setName('مفهوم').setDescription('التعريف بالهلال الأحمر'),
  new SlashCommandBuilder().setName('الموقع').setDescription('رابط موقع الهلال الأحمر')
].map(c => c.toJSON());

// يقرأ أعضاء السيرفر ويحفظ كل عضو تحت أعلى رتبة معه
let syncing = null;
function syncRoster() {
  // لو فيه مزامنة شغالة الآن، نرجّع نفس النتيجة بدل ما نشغّل اثنتين مع بعض
  if (!syncing) syncing = doSync().finally(() => { syncing = null; });
  return syncing;
}

async function doSync() {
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
    try {
      const rest = new REST({ version: '10' }).setToken(BOT_TOKEN);
      const route = GUILD_ID
        ? Routes.applicationGuildCommands(DISCORD_CLIENT_ID, GUILD_ID)
        : Routes.applicationCommands(DISCORD_CLIENT_ID);
      await rest.put(route, { body: commands });
    } catch (e) {
      // لا نوقف الموقع لو فشل تسجيل الأوامر (مثلاً CLIENT_ID غلط)
      console.error('[bot] فشل تسجيل الأوامر:', e.message);
    }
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
        .setDescription(c.tasks.map(t => `${t.icon} **${t.title}**\n${t.desc}`).join('\n\n').slice(0, 4000) || 'لا توجد مهام.');
    } else if (i.commandName === 'مدراء') {
      const lines = c.managers.map(m => `**${m.rank}**: ${m.discordId ? `<@${m.discordId}>` : m.name}`);
      const roster = db.getRoster();
      for (const r of c.ranks || []) {
        const list = roster.filter(m => m.rank === r.name);
        if (list.length) lines.push(`\n**${r.name}**: ${list.map(m => `<@${m.id}>`).join(' ')}`);
      }
      embed.setTitle('مدراء ' + c.site.name).setDescription(lines.join('\n').slice(0, 4000) || 'لا يوجد مدراء.');
    } else if (i.commandName === 'مفهوم') {
      embed.setTitle(c.concept.title).setDescription(c.concept.text);
    } else if (i.commandName === 'الموقع') {
      embed.setTitle(c.site.name).setDescription(SITE_URL);
    }
    await i.reply({ embeds: [embed] });
  });

  client.login(BOT_TOKEN).catch(e => console.error('[bot]', e.message));
}

module.exports = { startBot, syncRoster };
