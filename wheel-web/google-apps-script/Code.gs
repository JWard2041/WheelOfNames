/**
 * Wheel of Names: sends names from this spreadsheet to the wheel.
 *
 * Setup: in the spreadsheet choose Extensions > Apps Script, paste this over
 * whatever is there, edit the settings below, then Deploy > New deployment >
 * Web app, "Execute as: Me", "Who has access: Anyone". Copy the link that ends
 * in /exec into the wheel.
 *
 * It only ever sends names. No other column leaves the spreadsheet.
 * The reply format matches the original script, so the old app still works too.
 */

// ---- Settings -------------------------------------------------------------

/** Name of the tab that holds the responses. */
var SHEET_NAME = 'Form Responses 1';

/** Columns, counting from 1 (A = 1, B = 2, C = 3). Use 0 for "I don't have one". */
var DATE_COLUMN = 1;
var NAME_COLUMN = 2;
var YES_COLUMN = 3; // only rows with "yes" here are sent

/**
 * Optional. Anyone who has the web app link can read the names, so set a
 * password here if the link might get around. Then add it to the end of the
 * link you paste into the wheel:  .../exec?key=your-password
 */
var ACCESS_KEY = '';

// ---------------------------------------------------------------------------

function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    if (ACCESS_KEY && params.key !== ACCESS_KEY) {
      return reply({ error: 'Wrong or missing key. The link should end in ?key= followed by the password set in the script.' });
    }
    if (params.date && !/^\d{4}-\d{2}-\d{2}$/.test(params.date)) {
      return reply({ error: 'The date should look like 2025-01-02.' });
    }

    var book = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = book.getSheetByName(SHEET_NAME);
    if (!sheet) {
      return reply({ error: 'There is no tab called "' + SHEET_NAME + '" in the spreadsheet.' });
    }
    return reply(pickNames(sheet.getDataRange().getValues(), params.date, book.getSpreadsheetTimeZone()));
  } catch (err) {
    return reply({ error: err.message });
  }
}

/** Names from the rows that match. Rows with blank or odd cells are skipped, not fatal. */
function pickNames(rows, date, timeZone) {
  var names = [];
  for (var i = 1; i < rows.length; i++) {
    var row = rows[i];
    if (date && DATE_COLUMN && dayOf(row[DATE_COLUMN - 1], timeZone) !== date) continue;
    if (YES_COLUMN && !isYes(row[YES_COLUMN - 1])) continue;
    var name = String(row[NAME_COLUMN - 1]).trim();
    if (name) names.push(name);
  }
  return names;
}

/** The calendar day in the spreadsheet's own time zone, so evening responses stay on the right date. */
function dayOf(value, timeZone) {
  var when = value instanceof Date ? value : new Date(value);
  if (value === '' || isNaN(when.getTime())) return '';
  return Utilities.formatDate(when, timeZone, 'yyyy-MM-dd');
}

function isYes(value) {
  return value === true || /^(yes|y|true)$/i.test(String(value).trim());
}

function reply(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}
