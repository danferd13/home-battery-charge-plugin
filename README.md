# Home Battery Charge

Shows how full your Tesla Powerwall is, and how much power is going in or out, on a key or dial of an **Elgato Stream Deck** or a **Cooler Master MasterHUB**.

![Four keys: 64% and charging, 31% and discharging, 2.3 kW charging, 1.4 kW discharging](docs/keys.gif)

> **Unofficial.** This project is not affiliated with, endorsed by or supported by Tesla, Elgato, Cooler Master or HubDeck.
> It uses a Tesla connection that Tesla does not offer to outside apps, so **Tesla could stop it working at any time**.
> Powerwall and Tesla are trademarks of Tesla, Inc.

## Install

You need Windows 10 or 11, and a Tesla account that shows your Powerwall in the Tesla app. The same download works on both devices.

**[Download HomeBatteryCharge.streamDeckPlugin](../../releases/latest)**, then follow the steps for your device.

### Elgato Stream Deck

You need the Stream Deck app, version 6.5 or newer.

1. Double-click the downloaded file and confirm the install.
2. In the Stream Deck app, find **Home Battery Charge** in the list on the right. Drag **Battery charge** or **Battery power** onto a key, or onto a dial on a Stream Deck +.
3. Click that key. Below the deck, press **Sign in to Tesla** and sign in.

### Cooler Master MasterHUB

The MasterHUB runs this plugin through [HubDeck](https://github.com/Przemotar/hubdeck), a free app that replaces the MasterHUB's own software. Quit the official MasterHUB app first, because two apps can't drive the deck at once. HubDeck also needs [Node.js](https://nodejs.org) 20 or newer to run plugins like this one.

1. In HubDeck, open **Settings > Plugins** and pick the downloaded file, or drop the file onto HubDeck's window.
2. Give a key or the dial the action **Battery charge** or **Battery power**.
3. In that key's settings, press **Sign in to Tesla** and sign in.

If you use both devices on one PC, you only need to sign in once.

To update, install the newer file over the old one. Your sign-in is kept.

## What it shows

There are two actions, and you can use both:

- **Battery charge** shows the percentage. The battery is green from 40%, amber from 15% and red below that. To see the power as well, tick **Also show the power in kW on this key** in its settings.
- **Battery power** shows how many kilowatts are going into or out of the battery.

On both:

- Green arrows moving up mean it is charging. Amber arrows moving down mean it is discharging. With no arrows, less than 100 watts is flowing.
- A dial has no arrows. It says Charging or Discharging instead.
- It updates once a minute. Press the key to refresh it.
- If Tesla can't be reached for five minutes, the key turns grey and shows how old the reading is.
- **Sign in** means there is no working sign-in. Press the key, or use the button in its settings.

If your account has more than one home with a Powerwall, it shows the first one Tesla lists.

## Your Tesla sign-in

Please read this before you sign in.

- **You sign in on Tesla's own page**, in a small window that shows the site's address (`https://auth.tesla.com`). The plugin never sees your password.
- **The sign-in it saves covers your whole Tesla account**, including any Tesla cars. Tesla has no narrower kind for this connection. The plugin itself only asks for your list of products and your battery's live status. You can check that in [`src/tesla.js`](src/tesla.js).
- **It stays on your PC**, in `%LOCALAPPDATA%\HomeBatteryCharge`, encrypted by Windows for your Windows user. Other programs that you run as the same user could still open it, so only use the plugin on a PC you trust.
- **It is only ever sent to Tesla.** There is no server in between, and no tracking.

**To remove it,** press **Sign out** in the key's settings. That deletes the saved sign-in and the last reading from your PC. Do this before you uninstall, because uninstalling does not delete them; you can also delete the folder above yourself. Signing out does not tell Tesla to cancel the sign-in. If you think someone copied it, change your Tesla password.

## Problems

| What you see | What to do |
|---|---|
| "Windows is missing the WebView2 Runtime" | Install the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) from Microsoft. Windows 11 already has it. |
| "No data", or a grey key | Check that the Tesla app shows your Powerwall. The plugin tries again by itself, at most 15 minutes apart. |
| "Tesla sign-in did not finish (HTTP 403)" | Tesla refused the connection. Try later, and look in this project's issues. |
| The settings stay on "Connecting ..." | Wait half a minute after installing, or click another key and then this one again. |
| An update says files are in use | Close any open Tesla sign-in window, or restart the PC, then install again. |
| Nothing happens in HubDeck | Install Node.js 20 or newer, then restart HubDeck. |

When you report a problem, never post your Tesla email, password, or anything from the `HomeBatteryCharge` folder.

## Build it yourself

With Node.js 20.11 or newer:

```
npm ci
npm test
npm run pack
```

The plugin file is written to `dist`. The sign-in window and encryption tests only run on Windows.

## Credits

The way to sign in and read the charge was worked out by [pypowerwall](https://github.com/jasonacox/pypowerwall), [TeslaPy](https://github.com/tdorssers/TeslaPy) and [tesla_auth](https://github.com/adriankumpf/tesla_auth). The download includes [ws](https://github.com/websockets/ws) (MIT) and Microsoft's [WebView2](https://www.nuget.org/packages/Microsoft.Web.WebView2) files (BSD style); their licences are in its `licenses` folder.

## Licence

[MIT](LICENSE)
