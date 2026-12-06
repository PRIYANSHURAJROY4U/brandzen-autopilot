# Adding the secrets (about 20 minutes, once)

Paste each value yourself. Nobody else, Claude included, needs to see it. Each command below asks for the value: paste it and press Enter. Run them in PowerShell.

## 1. Claude (makes the posts)

```powershell
claude setup-token
```

It opens the browser, you approve, and it prints a token starting `sk-ant-oat`. Copy it, then:

```powershell
gh secret set CLAUDE_CODE_OAUTH_TOKEN --repo PRIYANSHURAJROY4U/brandzen-autopilot
```

## 2. ElevenLabs (Viraj voice)

elevenlabs.io > Developers > API keys > Create key (Text to Speech access is enough). Then:

```powershell
gh secret set ELEVENLABS_API_KEY --repo PRIYANSHURAJROY4U/brandzen-autopilot
```

## 3. Telegram (notifications on your phone)

1. In Telegram, open **@BotFather**, send `/newbot`, give it a name and a username ending in `bot`. It replies with a token like `123456:ABC...`.
2. Open your new bot and send it any message, such as `hi`.
3. In a browser open `https://api.telegram.org/bot<TOKEN>/getUpdates` (your token in place of `<TOKEN>`). Find `"chat":{"id":` followed by a number. That number is your chat id.

```powershell
gh secret set TELEGRAM_BOT_TOKEN --repo PRIYANSHURAJROY4U/brandzen-autopilot
```

```powershell
gh secret set TELEGRAM_CHAT_ID --repo PRIYANSHURAJROY4U/brandzen-autopilot
```

## 4. Instagram (posting at 8 PM)

1. Go to developers.facebook.com > My Apps > **Create app**. Pick the use case **Manage messaging and content on Instagram**. No Facebook Page is needed. Any app name works, for example "BrandZen autopilot".
2. In the app: **Instagram > API setup with Instagram login**.
3. Under **Generate access tokens**, click **Add account** and log in as **@brandzen4u**. Allow content publishing.
4. Click **Generate token** next to brandzen4u and copy it. This long-lived token lasts 60 days; the `refresh-token` workflow renews it.

```powershell
gh secret set IG_ACCESS_TOKEN --repo PRIYANSHURAJROY4U/brandzen-autopilot
```

The app can stay in development mode: it only posts to your own account.

## 5. Optional: let the token renew itself

github.com > Settings > Developer settings > Fine-grained tokens > **Generate new token**. Set Repository access to *Only brandzen-autopilot* and Permissions > Secrets to *Read and write*. Copy it, then:

```powershell
gh secret set GH_PAT --repo PRIYANSHURAJROY4U/brandzen-autopilot
```

Without it you get a Telegram reminder and you redo step 4 every 60 days.
