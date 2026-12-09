/*
 * Oak Out-of-Hours Send
 * ---------------------
 * Runs when you press Send in Outlook.
 *
 *  - Mon-Fri 07:00-17:59 (UK time), not a bank holiday  -> sends immediately
 *  - Any other time                                     -> delivery scheduled for
 *                                                          07:00 on the next working day
 *  - "Send immediately" ribbon button pressed            -> sends immediately
 *  - A delivery time you set yourself (Delay Delivery)   -> left alone
 *
 * The delay is held by Exchange Online (item.delayDeliveryTime, Mailbox 1.13), so the
 * email still goes out if your laptop is switched off.
 *
 * This single file is used by every Outlook runtime (classic Outlook's JavaScript-only
 * runtime and the browser runtime in commands.html), so it must stay plain ES5-style
 * script with no imports.
 */

/* ===================== Settings ===================== */

var OOH_CONFIG = {
  startHour: 7,   // working day starts 07:00
  endHour: 18,    // working day ends 18:00 (18:00 itself counts as out of hours)
  sendHour: 7,    // scheduled emails are delivered at 07:00
  sendMinute: 0,
  // Mon=1 ... Fri=5
  workingDays: [1, 2, 3, 4, 5],
  // Warn this many days before the bank holiday list runs out.
  holidayListWarningDays: 90
};

// England and Wales bank holidays, from https://www.gov.uk/bank-holidays.json
// (retrieved 9 Dec 2026). Run tools/update-holidays.js to refresh this list.
// BANK_HOLIDAYS_START
var OOH_BANK_HOLIDAYS = [
  "2025-01-01", "2025-04-18", "2025-04-21", "2025-05-05", "2025-05-26", "2025-08-25", "2025-12-25", "2025-12-26",
  "2026-01-01", "2026-04-03", "2026-04-06", "2026-05-04", "2026-05-25", "2026-08-31", "2026-12-25", "2026-12-28",
  "2027-01-01", "2027-03-26", "2027-03-29", "2027-05-03", "2027-05-31", "2027-08-30", "2027-12-27", "2027-12-28",
  "2028-01-03", "2028-04-14", "2028-04-17", "2028-05-01", "2028-05-29", "2028-08-28", "2028-12-25", "2028-12-26",
  "2029-01-01", "2029-03-30", "2029-04-02", "2029-05-07", "2029-05-28", "2029-08-27", "2029-12-25", "2029-12-26"
];
// BANK_HOLIDAYS_END

var OOH_VERSION = "v5";
var OOH_BYPASS_KEY = "oakSendImmediately";
var OOH_INFOBAR_KEY = "oakOutOfHours";
var OOH_BYPASS_INFOBAR_KEY = "oakSendImmediatelyOn";
var OOH_HOLIDAY_WARNING_KEY = "oakHolidayListWarning";

/* ===================== UK time helpers ===================== */
// UK clocks: GMT (UTC+0) in winter, BST (UTC+1) from 01:00 UTC on the last Sunday of
// March until 01:00 UTC on the last Sunday of October. Calculated directly so the add-in
// doesn't depend on time zone support in the Outlook runtime.

function oohLastSundayUtc(year, monthIndex) {
  // Day 0 of the next month = last day of this month.
  var d = new Date(Date.UTC(year, monthIndex + 1, 0));
  d.setUTCDate(d.getUTCDate() - d.getUTCDay());
  return d.getUTCDate();
}

function oohUkOffsetHours(utcDate) {
  var y = utcDate.getUTCFullYear();
  var bstStart = Date.UTC(y, 2, oohLastSundayUtc(y, 2), 1, 0, 0);
  var bstEnd = Date.UTC(y, 9, oohLastSundayUtc(y, 9), 1, 0, 0);
  var t = utcDate.getTime();
  return t >= bstStart && t < bstEnd ? 1 : 0;
}

// Returns the UK wall-clock fields for a UTC instant.
function oohToUk(utcDate) {
  var shifted = new Date(utcDate.getTime() + oohUkOffsetHours(utcDate) * 3600000);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(), // 0-11
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    weekday: shifted.getUTCDay() // 0=Sun
  };
}

// Converts a UK wall-clock time to a real (UTC) Date. Only used for 07:00, which is never
// inside a clock change, so there is no ambiguity.
function oohUkWallClockToUtc(year, month, day, hour, minute) {
  var guess = new Date(Date.UTC(year, month, day, hour, minute, 0));
  var offset = oohUkOffsetHours(new Date(guess.getTime() - 3600000));
  return new Date(guess.getTime() - offset * 3600000);
}

function oohPad(n) {
  return (n < 10 ? "0" : "") + n;
}

function oohDateKey(year, month, day) {
  return year + "-" + oohPad(month + 1) + "-" + oohPad(day);
}

function oohIsWorkingDay(year, month, day) {
  var weekday = new Date(Date.UTC(year, month, day)).getUTCDay();
  if (OOH_CONFIG.workingDays.indexOf(weekday) === -1) return false;
  return OOH_BANK_HOLIDAYS.indexOf(oohDateKey(year, month, day)) === -1;
}

/*
 * Core rule. Returns null if the email can go now, otherwise the Date it should be
 * delivered at.
 */
function oohGetScheduledTime(nowUtc) {
  var uk = oohToUk(nowUtc);
  var working = oohIsWorkingDay(uk.year, uk.month, uk.day);

  if (working && uk.hour >= OOH_CONFIG.startHour && uk.hour < OOH_CONFIG.endHour) {
    return null; // inside working hours
  }

  // Before 07:00 on a working day -> 07:00 today. Otherwise look from tomorrow.
  var startOffset = working && uk.hour < OOH_CONFIG.sendHour ? 0 : 1;
  for (var i = startOffset; i < 40; i++) {
    var d = new Date(Date.UTC(uk.year, uk.month, uk.day + i));
    var y = d.getUTCFullYear(), m = d.getUTCMonth(), dd = d.getUTCDate();
    if (oohIsWorkingDay(y, m, dd)) {
      return oohUkWallClockToUtc(y, m, dd, OOH_CONFIG.sendHour, OOH_CONFIG.sendMinute);
    }
  }
  return null; // should never happen
}

var OOH_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
var OOH_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function oohDescribe(utcDate) {
  var uk = oohToUk(utcDate);
  return OOH_DAYS[uk.weekday] + " " + uk.day + " " + OOH_MONTHS[uk.month] + " at " +
    oohPad(uk.hour) + ":" + oohPad(uk.minute);
}

// True if the bank holiday list ends within the warning window.
function oohHolidayListRunningOut(nowUtc) {
  var last = OOH_BANK_HOLIDAYS[OOH_BANK_HOLIDAYS.length - 1];
  var lastYear = parseInt(last.substring(0, 4), 10);
  // The list is "complete" up to 31 Dec of its last year.
  var coverEnd = Date.UTC(lastYear, 11, 31);
  return coverEnd - nowUtc.getTime() < OOH_CONFIG.holidayListWarningDays * 86400000;
}

/* ===================== Outlook plumbing ===================== */

function oohPromise(fn) {
  return new Promise(function (resolve) {
    try {
      fn(function (result) { resolve(result); });
    } catch (e) {
      resolve({ status: "failed", error: e });
    }
  });
}

function oohSucceeded(result) {
  return result && result.status === Office.AsyncResultStatus.Succeeded;
}

// Adds a time limit so a callback that never fires can't leave Outlook waiting.
function oohWithTimeout(promise, ms, fallback) {
  return Promise.race([
    promise,
    new Promise(function (resolve) { setTimeout(function () { resolve(fallback); }, ms); })
  ]);
}

// The "Send immediately" flag is stored two ways (session data and a custom property on
// the draft) so it is seen whichever Outlook runtime handles the Send.
function oohLoadCustomProps(item, ms) {
  if (!item.loadCustomPropertiesAsync) return Promise.resolve(null);
  return oohWithTimeout(
    oohPromise(function (cb) { item.loadCustomPropertiesAsync(cb); })
      .then(function (r) { return oohSucceeded(r) ? r.value : null; }),
    ms || 5000, null);
}

// Has the "Send immediately" button been switched on for this email?
// Both stores are checked at the same time, each with a short time limit, so Send is never held up.
function oohGetBypass(item) {
  var fromSession = !item.sessionData ? Promise.resolve(false) : oohWithTimeout(
    oohPromise(function (cb) { item.sessionData.getAsync(OOH_BYPASS_KEY, cb); })
      .then(function (r) { return oohSucceeded(r) && r.value === "true"; }),
    2500, false);

  var fromProps = oohLoadCustomProps(item, 2500).then(function (props) {
    try { return !!props && props.get(OOH_BYPASS_KEY) === "true"; } catch (e) { return false; }
  });

  return Promise.all([fromSession, fromProps]).then(function (r) { return r[0] || r[1]; });
}

function oohSetBypass(item, on) {
  var sessionJob = !item.sessionData ? Promise.resolve(false) : oohWithTimeout(
    oohPromise(function (cb) {
      if (on) item.sessionData.setAsync(OOH_BYPASS_KEY, "true", cb);
      else item.sessionData.removeAsync(OOH_BYPASS_KEY, cb);
    }).then(oohSucceeded),
    5000, false);

  var propsJob = oohLoadCustomProps(item).then(function (props) {
    if (!props) return false;
    if (on) props.set(OOH_BYPASS_KEY, "true");
    else props.remove(OOH_BYPASS_KEY);
    return oohWithTimeout(
      oohPromise(function (cb) { props.saveAsync(cb); }).then(oohSucceeded),
      5000, false);
  });

  return Promise.all([sessionJob, propsJob]).then(function (results) {
    return { status: results[0] || results[1] ? Office.AsyncResultStatus.Succeeded : "failed" };
  });
}

function oohInfobar(item, key, message) {
  return oohPromise(function (cb) {
    item.notificationMessages.replaceAsync(key, {
      type: Office.MailboxEnums.ItemNotificationMessageType.InformationalMessage,
      message: message.substring(0, 150),
      icon: "Icon.16x16",
      persistent: false
    }, cb);
  });
}

function oohRemoveInfobar(item, key) {
  return oohPromise(function (cb) { item.notificationMessages.removeAsync(key, cb); });
}

/* ---------- OnMessageSend ---------- */

function onMessageSendHandler(event) {
  var finished = false;
  function finish(outcome) {
    if (finished) return;
    finished = true;
    try {
      if (outcome.allow) event.completed({ allowEvent: true });
      else event.completed({ allowEvent: false, errorMessage: outcome.message });
    } catch (e) { /* ignore */ }
  }
  // Safety net: never leave Send waiting indefinitely.
  setTimeout(function () {
    finish({
      allow: false,
      message: "Out-of-Hours Send didn't respond in time. Try Send again, or use 'Send immediately' if it needs to go now."
    });
  }, 20000);

  var item;
  try {
    item = Office.context.mailbox.item;
  } catch (e) {
    finish({ allow: false, message: "Out-of-Hours Send couldn't start. Try Send again." });
    return;
  }

  var when = oohGetScheduledTime(new Date());
  if (!when) {
    finish({ allow: true }); // working hours: nothing to check
    return;
  }

  oohGetBypass(item)
    .then(function (bypass) {
      if (bypass) return { allow: true };

      return oohWithTimeout(
        oohPromise(function (cb) { item.delayDeliveryTime.getAsync(cb); }), 4000, null)
        .then(function (existing) {
          // Respect a delivery time you set manually (Options > Delay Delivery).
          if (oohSucceeded(existing) && existing.value && new Date(existing.value).getTime() > Date.now()) {
            return { allow: true };
          }
          return oohWithTimeout(
            oohPromise(function (cb) { item.delayDeliveryTime.setAsync(when, cb); }), 8000, null)
            .then(function (r) {
              if (!oohSucceeded(r)) {
                return {
                  allow: false,
                  message: "Out-of-Hours Send couldn't schedule this email for " + oohDescribe(when) +
                    " (" + (r && r.error ? r.error.message : "no response") +
                    "). Try Send again, or use 'Send immediately' if it needs to go now. [" + OOH_VERSION + "]"
                };
              }
              // Read the time back to make sure Outlook actually stored it before letting the email go.
              return oohWithTimeout(
                oohPromise(function (cb) { item.delayDeliveryTime.getAsync(cb); }), 4000, null)
                .then(function (check) {
                  var stored = oohSucceeded(check) && check.value ? new Date(check.value).getTime() : 0;
                  if (stored && Math.abs(stored - when.getTime()) < 120000) return { allow: true };
                  return {
                    allow: false,
                    message: "This Outlook didn't keep the scheduled time (" + oohDescribe(when) +
                      "), so the email was not sent. Use 'Send immediately' to send now, or send it from classic Outlook. [" +
                      OOH_VERSION + "]"
                  };
                });
            });
        });
    })
    .then(finish)
    .catch(function (e) {
      finish({
        allow: false,
        message: "Out-of-Hours Send hit an error (" + (e && e.message ? e.message : e) +
          "). Try Send again, or use 'Send immediately'."
      });
    });
}

/* ---------- OnNewMessageCompose: heads-up banner ---------- */

function onNewMessageComposeHandler(event) {
  var item = Office.context.mailbox.item;
  var now = new Date();
  var jobs = [];

  var when = oohGetScheduledTime(now);
  if (when) {
    jobs.push(oohInfobar(item, OOH_INFOBAR_KEY,
      "Out of hours: if sent now, this email will be delivered " + oohDescribe(when) +
      ". Use 'Send immediately' to override. [" + OOH_VERSION + "]"));
  }
  if (oohHolidayListRunningOut(now)) {
    jobs.push(oohInfobar(item, OOH_HOLIDAY_WARNING_KEY,
      "Out-of-Hours Send: the bank holiday list is nearly out of date. Run tools/update-holidays.js and redeploy."));
  }

  Promise.all(jobs).then(function () { event.completed(); }, function () { event.completed(); });
}

/* ---------- OnMessageRecipientsChanged: same banner, second trigger ---------- */
// Backup for Outlook on the web / new Outlook, where OnNewMessageCompose doesn't always fire.
// Also refreshes the delivery time shown if the email has been open a while.

function onMessageRecipientsChangedHandler(event) {
  var finished = false;
  function finish() {
    if (finished) return;
    finished = true;
    try { event.completed(); } catch (e) { /* ignore */ }
  }
  setTimeout(finish, 10000);

  var item;
  try { item = Office.context.mailbox.item; } catch (e) { finish(); return; }

  var when = oohGetScheduledTime(new Date());
  if (!when) {
    // Now inside working hours: clear any stale out-of-hours banner.
    oohRemoveInfobar(item, OOH_INFOBAR_KEY).then(finish, finish);
    return;
  }

  oohGetBypass(item)
    .then(function (bypass) {
      if (bypass) return null; // "Send immediately is ON" banner is already showing
      return oohInfobar(item, OOH_INFOBAR_KEY,
        "Out of hours: if sent now, this email will be delivered " + oohDescribe(when) +
        ". Use 'Send immediately' to override. [" + OOH_VERSION + "]");
    })
    .then(finish, finish);
}

/* ---------- Ribbon button: toggle "Send immediately" ---------- */

function toggleSendImmediately(event) {
  var finished = false;
  function finish() {
    if (finished) return;
    finished = true;
    try { event.completed(); } catch (e) { /* ignore */ }
  }
  // Never leave the "working on your request" message stuck.
  setTimeout(finish, 15000);

  var item;
  try {
    item = Office.context.mailbox.item;
  } catch (e) {
    finish();
    return;
  }

  oohGetBypass(item)
    .then(function (current) {
      var turnOn = !current;
      return oohSetBypass(item, turnOn).then(function (r) {
        if (!oohSucceeded(r)) {
          return oohInfobar(item, OOH_BYPASS_INFOBAR_KEY,
            "Couldn't switch on 'Send immediately'. Please try again.");
        }
        if (turnOn) {
          return oohRemoveInfobar(item, OOH_INFOBAR_KEY).then(function () {
            return oohInfobar(item, OOH_BYPASS_INFOBAR_KEY,
              "Send immediately is ON: this email will skip the out-of-hours delay. Click the button again to undo.");
          });
        }
        return oohRemoveInfobar(item, OOH_BYPASS_INFOBAR_KEY).then(function () {
          var when = oohGetScheduledTime(new Date());
          if (!when) return null;
          return oohInfobar(item, OOH_INFOBAR_KEY,
            "Send immediately is OFF. If sent now, this email will be delivered " + oohDescribe(when) + ".");
        });
      });
    })
    .then(finish, finish);
}

/* ---------- Registration ---------- */

// Ribbon commands in classic Outlook need Office to be initialised before they can use
// the mailbox; without this the button gets stuck on "working on your request".
if (typeof Office !== "undefined" && typeof Office.onReady === "function") {
  Office.onReady(function () {});
}

if (typeof Office !== "undefined" && Office.actions && Office.actions.associate) {
  Office.actions.associate("onMessageSendHandler", onMessageSendHandler);
  Office.actions.associate("onNewMessageComposeHandler", onNewMessageComposeHandler);
  Office.actions.associate("onMessageRecipientsChangedHandler", onMessageRecipientsChangedHandler);
  Office.actions.associate("toggleSendImmediately", toggleSendImmediately);
}

// For the Node test suite only (ignored inside Outlook).
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    oohGetScheduledTime: oohGetScheduledTime,
    oohToUk: oohToUk,
    oohDescribe: oohDescribe,
    oohIsWorkingDay: oohIsWorkingDay,
    oohHolidayListRunningOut: oohHolidayListRunningOut,
    OOH_BANK_HOLIDAYS: OOH_BANK_HOLIDAYS
  };
}
