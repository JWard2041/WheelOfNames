# Wheel of Names (web version)

Pulls names from a Google Sheet, puts them on a wheel and picks one. A rebuild of the
Python app in this repository that runs in any browser on Windows, Mac, Chromebook or phone,
and stays smooth with hundreds of names.

## Use it

1. Download `WheelOfNames.html` and double-click it. There is nothing to install.
2. Open **Sheet link** on the right and paste your Apps Script link (it ends in `/exec`).
   See [Connect a spreadsheet](#connect-a-spreadsheet) to make one.
3. Check the date (it starts on today) and choose **Get names**.
4. Choose **Spin**, or press the space bar.

The link, names, winners and settings are remembered in that browser. No connection? Choose
**Paste a list** and paste names, or cells copied from the spreadsheet.

### What it does

- **Big lists.** Tested up to 2,000 names. Past about 200, names on any wheel are too small to
  read from the back of a room, so the pointer is a sign showing the current name in large type,
  with the names before and after it scrolling past.
- **Keeps up with sign-ups.** Turn on *Check for new names every 30 seconds* and people who fill
  out the card late are added without a click. It never changes the wheel during a spin.
- **No repeat winners.** Take a winner off after each spin, by hand or automatically. They stay off
  when the sheet refreshes, and can be put back.
- **Winners list** with times, and a download for a spreadsheet.
- **Full screen** (F) hides the names panel for the audience.
- **Fair.** The winner is drawn evenly at random before the wheel moves. The spin only shows the result.
- Repeated names are pointed out, with one button to keep one of each.
- Your own heading, spin length from 3 to 30 seconds, sound (M) and confetti.

## Connect a spreadsheet

**Apps Script (recommended).** Only names leave the sheet, so phone numbers and emails stay private.

1. In the spreadsheet choose **Extensions → Apps Script**.
2. Paste in [`google-apps-script/Code.gs`](google-apps-script/Code.gs) and check the settings at
   the top: tab name, and which columns hold the date, name and yes/no answer.
3. **Deploy → New deployment → Web app**. Execute as **Me**, access **Anyone**.
4. Copy the link ending in `/exec`.

The script from the old app works too, as long as its access is **Anyone**. This version fixes a few
things: a blank or odd cell no longer makes the whole request fail, evening responses use the
spreadsheet's time zone, you can ask for all dates at once, and you can set a password. The old app
can read this one.

> **Anyone with the `/exec` link can read the names**, so keep it out of public places. The old app's
> link is in this public repository: make a **new** deployment for the wheel instead of reopening that
> one. For extra safety set `ACCESS_KEY` in the script and add `?key=your-password` to the link you
> paste into the wheel.

If the wheel says Google didn't let it read the script, the access setting is almost always the cause.

**Plain sheet link.** Paste the address of a sheet shared with "Anyone with the link". The date, name
and yes/no columns are worked out for you and can be changed. Everyone with that link can read the
*whole* sheet, so don't use this for contact details.

## Change it

Needs [Node.js](https://nodejs.org) 22 or newer.

```bash
npm install
npx playwright install chromium   # once, for the browser tests
npm start                         # http://localhost:5173, rebuilds as you edit
npm test                          # everything, about two minutes
npm run bench                     # frames per second by list size
```

`npm run build` turns `src/` into `WheelOfNames.html`. Edit `src/`, not the built file.

| Folder | What's in it |
| --- | --- |
| `src/core/` | Logic with no page code: the draw, spin maths, reading sheets and lists, colours |
| `src/ui/` | Drawing the wheel, sound, confetti, saved data |
| `src/main.js` | Connects the page to the logic |
| `tests/unit/` | Logic tests, including the Apps Script run against a fake spreadsheet |
| `tests/e2e/` | The built page in a real browser, with a stand-in for Google |

The tests never contact Google. After changing `src/core/sheet.js` or `src/ui/google-table.js`, also try
a real sheet with `WheelOfNames.html` opened from disk: Google treats that differently from a web server.

The wheel is painted once and then only rotated, so each frame costs the same for 10 names as for
2,000. The page's security policy lets it contact Google and nothing else.

Fonts: Barlow, under the [SIL Open Font License](src/assets/fonts/OFL.txt).
