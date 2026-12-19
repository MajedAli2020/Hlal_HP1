// بوت الديسكورد - يقرأ نفس المحتوى اللي تعدله من لوحة التحكم
const {
  Client, Events, GatewayIntentBits, EmbedBuilder, REST, Routes, SlashCommandBuilder
} = require('discord.js');
const db = require('./db');

const GOLD = 0xe6b45a;

const commands = [
  new SlashCommandBuilder().setName('مهام').setDescription('عرض مهام الهلال الأحمر'),
  new SlashCommandBuilder().setName('مدراء').setDescription('عرض مدراء الهلال الأحمر'),
  new SlashCommandBuilder().setName('مفهوم').setDescription('التعريف بالهلال الأحمر'),
  new SlashCommandBuilder().setName('الموقع').setDescription('رابط موقع الهلال الأحمر')
].map(c => c.toJSON());

function startBot() {
  const { BOT_TOKEN, DISCORD_CLIENT_ID, GUILD_ID, SITE_URL = 'http://localhost:3000' } = process.env;
  if (!BOT_TOKEN) {
    console.log('[bot] BOT_TOKEN غير موجود - البوت متوقف');
    return;
  }

  const client = new Client({ intents: [GatewayIntentBits.Guilds] });

  client.once(Events.ClientReady, async () => {
    const rest = new REST({ version: '10' }).setToken(BOT_TOKEN);
    const route = GUILD_ID
      ? Routes.applicationGuildCommands(DISCORD_CLIENT_ID, GUILD_ID)
      : Routes.applicationCommands(DISCORD_CLIENT_ID);
    await rest.put(route, { body: commands });
    console.log(`[bot] جاهز: ${client.user.tag}`);
  });

  client.on('interactionCreate', async i => {
    if (!i.isChatInputCommand()) return;
    const c = db.get();
    const embed = new EmbedBuilder().setColor(GOLD).setFooter({ text: c.site.name });

    if (i.commandName === 'مهام') {
      embed.setTitle('مهام ' + c.site.name)
        .setDescription(c.tasks.map(t => `${t.icon} **${t.title}**\n${t.desc}`).join('\n\n') || 'لا توجد مهام.');
    } else if (i.commandName === 'مدراء') {
      // نجمع المدراء حسب المنصب
      const groups = new Map();
      c.managers.forEach(m => {
        const rank = (m.rank || '').trim() || 'بدون رتبة';
        groups.set(rank, [...(groups.get(rank) || []), m.name]);
      });
      const lines = [...groups].map(([rank, names]) => `**${rank}**: ${names.join('، ')}`);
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

module.exports = { startBot };
