import { Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder, PermissionFlagsBits } from 'discord.js';

export function createDiscordController({ env = process.env, getMinecraft, getUptime, log = () => {}, onUpdate = () => {} }) {
  const configured = Boolean(env.DISCORD_TOKEN && env.DISCORD_CLIENT_ID);
  let client = null;
  let state = { status: configured ? 'offline' : 'not_configured', username: null, lastError: null };
  const commands = [
    new SlashCommandBuilder().setName('server-status').setDescription('Show the live Minecraft bot connection status'),
    new SlashCommandBuilder().setName('players').setDescription('List players currently visible to the bot'),
    new SlashCommandBuilder().setName('bot-status').setDescription('Show Discord and Minecraft bot status'),
    new SlashCommandBuilder().setName('uptime').setDescription('Show this service process uptime'),
    new SlashCommandBuilder().setName('help').setDescription('List bot commands'),
    new SlashCommandBuilder().setName('announce').setDescription('Post an admin announcement').addStringOption(o => o.setName('message').setDescription('Announcement text').setRequired(true).setMaxLength(1500)),
    new SlashCommandBuilder().setName('minecraft-chat').setDescription('Send an admin message to Minecraft').addStringOption(o => o.setName('message').setDescription('Chat message').setRequired(true).setMaxLength(200))
  ];
  function publish(patch) { state = { ...state, ...patch }; onUpdate({ ...state }); }
  function isAdmin(interaction) {
    const hasAdmin = interaction.memberPermissions?.has(PermissionFlagsBits.Administrator);
    const hasRole = env.DISCORD_ADMIN_ROLE_ID && interaction.member?.roles?.cache?.has(env.DISCORD_ADMIN_ROLE_ID);
    return Boolean(hasAdmin || hasRole);
  }
  function statusText() { const mc = getMinecraft(); return `Minecraft bot: **${mc.status}** (${mc.host}:${mc.port}).`; }
  async function registerCommands() {
    const rest = new REST({ version: '10' }).setToken(env.DISCORD_TOKEN);
    const body = commands.map(command => command.toJSON());
    if (env.DISCORD_GUILD_ID) await rest.put(Routes.applicationGuildCommands(env.DISCORD_CLIENT_ID, env.DISCORD_GUILD_ID), { body });
    else await rest.put(Routes.applicationCommands(env.DISCORD_CLIENT_ID), { body });
  }
  async function sendToAnnouncementChannel(text) {
    if (!client || state.status !== 'online') throw new Error('Discord bot is not online.');
    if (!env.DISCORD_ANNOUNCEMENT_CHANNEL_ID) throw new Error('Set DISCORD_ANNOUNCEMENT_CHANNEL_ID first.');
    const channel = await client.channels.fetch(env.DISCORD_ANNOUNCEMENT_CHANNEL_ID);
    if (!channel?.isTextBased()) throw new Error('Announcement channel is unavailable.');
    await channel.send({ content: text.slice(0, 1800), allowedMentions: { parse: [] } });
  }
  return {
    isConfigured: configured,
    async start() {
      if (!configured) return state;
      if (client) return state;
      publish({ status: 'connecting', lastError: null });
      try {
        client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent] });
        client.on('ready', () => {
          publish({ status: 'online', username: client.user.tag, lastError: null });
          log('discord', `Connected as ${client.user.tag}.`);
          if (env.DISCORD_ANNOUNCEMENT_CHANNEL_ID) void sendToAnnouncementChannel('FLIX WEB PROJECT management bot is online.').catch(error => log('discord', `Startup announcement failed: ${error.message}`, 'error'));
        });
        client.on('shardDisconnect', () => publish({ status: 'offline', username: null }));
        client.on('shardReconnecting', () => publish({ status: 'connecting' }));
        client.on('error', error => { publish({ status: 'error', lastError: error.message }); log('discord', error.message, 'error'); });
        client.on('interactionCreate', async interaction => {
          if (!interaction.isChatInputCommand()) return;
          try {
            const mc = getMinecraft();
            switch (interaction.commandName) {
              case 'server-status': await interaction.reply({ content: statusText(), ephemeral: true }); break;
              case 'players': await interaction.reply({ content: mc.players.length ? `Players (${mc.players.length}): ${mc.players.join(', ')}` : `No players currently visible. Minecraft status: ${mc.status}.`, ephemeral: true }); break;
              case 'bot-status': await interaction.reply({ content: `Discord: **${state.status}**. ${statusText()}`, ephemeral: true }); break;
              case 'uptime': await interaction.reply({ content: `Service uptime: ${Math.floor(getUptime())} seconds.`, ephemeral: true }); break;
              case 'help': await interaction.reply({ content: '`/server-status` `/players` `/bot-status` `/uptime` `/help` `/announce` `/minecraft-chat`', ephemeral: true }); break;
              case 'announce': {
                if (!isAdmin(interaction)) return interaction.reply({ content: 'Administrator or configured management role required.', ephemeral: true });
                const channelId = env.DISCORD_ANNOUNCEMENT_CHANNEL_ID || interaction.channelId;
                const channel = await client.channels.fetch(channelId);
                if (!channel?.isTextBased()) throw new Error('Announcement channel is unavailable.');
                await channel.send({ content: interaction.options.getString('message', true), allowedMentions: { parse: [] } });
                await interaction.reply({ content: 'Announcement sent.', ephemeral: true }); break;
              }
              case 'minecraft-chat': {
                if (!isAdmin(interaction)) return interaction.reply({ content: 'Administrator or configured management role required.', ephemeral: true });
                getMinecraft().sendChat(interaction.options.getString('message', true));
                await interaction.reply({ content: 'Message sent to Minecraft.', ephemeral: true }); break;
              }
            }
          } catch (error) {
            log('discord', error.message, 'error');
            if (interaction.replied || interaction.deferred) await interaction.followUp({ content: 'Command failed. Check the dashboard logs.', ephemeral: true }).catch(() => {});
            else await interaction.reply({ content: 'Command failed. Check the dashboard logs.', ephemeral: true }).catch(() => {});
          }
        });
        client.on('messageCreate', message => {
          if (message.author.bot || !env.DISCORD_ANNOUNCEMENT_CHANNEL_ID || message.channelId !== env.DISCORD_ANNOUNCEMENT_CHANNEL_ID) return;
          const clean = message.content.replace(/\s+/g, ' ').trim();
          if (!clean || clean.startsWith('/') || clean.length > 200) return;
          try { getMinecraft().sendChat(`[Discord] ${message.author.username}: ${clean}`); }
          catch (error) { log('discord', `Relay skipped: ${error.message}`); }
        });
        await client.login(env.DISCORD_TOKEN);
        await registerCommands();
        log('discord', 'Slash commands registered.');
        return state;
      } catch (error) {
        publish({ status: 'error', lastError: error.message }); log('discord', error.message, 'error');
        if (client) { client.destroy(); client = null; }
        return state;
      }
    },
    async stop() {
      if (client && state.status === 'online' && env.DISCORD_ANNOUNCEMENT_CHANNEL_ID) await sendToAnnouncementChannel('FLIX WEB PROJECT management bot is shutting down.').catch(error => log('discord', `Shutdown announcement failed: ${error.message}`, 'error'));
      if (client) client.destroy(); client = null;
      publish({ status: configured ? 'offline' : 'not_configured', username: null });
    },
    getState() { return { ...state }; },
    async announce(text) { await sendToAnnouncementChannel(text); },
    async relayMinecraftChat(message) {
      if (!client || state.status !== 'online' || !env.DISCORD_ANNOUNCEMENT_CHANNEL_ID) return;
      const safe = String(message).replace(/\s+/g, ' ').trim().slice(0, 400);
      if (!safe) return;
      try { await sendToAnnouncementChannel(`[Minecraft] ${safe}`); }
      catch (error) { log('discord', `Minecraft chat relay failed: ${error.message}`, 'error'); }
    },
    shutdown() { return this.stop(); }
  };
}
