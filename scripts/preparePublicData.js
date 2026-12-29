#!/usr/bin/env node
/**
 * preparePublicData.js — makes the dataset fit to publish.
 *
 * The importers copy photos and descriptions from other websites, whose
 * terms don't allow republishing them. Run this after ANY import or
 * enrichment, before committing campsites.json:
 *
 *   - photos: only Wikimedia Commons files stay (free licences), each with a
 *     link to its file page, which the licences require;
 *   - descriptions: replaced by short facts in our own words, found by the
 *     RULES below, plus the hand-written notes in data/siteNotes.json.
 *     Notes written by OpenStreetMap mappers (records no other site was
 *     merged into) stay: they come under OSM's licence;
 *   - directions longer than DIRECTIONS_MAX: dropped, they are copied prose.
 *     The Waze / Google Maps buttons do that job;
 *   - long price and hours texts: replaced from siteNotes.json.
 *
 * A processed record is marked `source.publicText`, so re-running is safe.
 * An importer that refreshes a record must drop that mark.
 *
 * USAGE  node scripts/preparePublicData.js [--dry-run]
 */

const fs = require("fs");
const path = require("path");
const { CAMPSITES, parseArgs } = require("./lib/importHelpers");

const notes = JSON.parse(fs.readFileSync(path.join(__dirname, "data/siteNotes.json"), "utf8"));
const dataset = JSON.parse(fs.readFileSync(CAMPSITES, "utf8"));
const args = parseArgs();

const DIRECTIONS_MAX = 120;

/** [pattern in the source text, Hebrew, English], in display order: dangers first. */
const RULES = [
  [/(?:בתחום|ב)\s?שטח אש|בשטח אש/, "החניון בשטח אש: חובה לתאם את ההגעה מראש, גם בסופי שבוע.", "The camp is in a military firing zone: you must arrange your visit in advance, weekends included."],
  [/המים במכלים מוגבלים/, "כמות המים במכלים מוגבלת. הביאו מספיק מים אתכם.", "The water tanks hold a limited supply. Bring enough water with you."],
  [/חניון שלט של רשות הטבע/, "חניון של רשות הטבע והגנים: ללא תשלום וללא הזמנה.", "A Nature and Parks Authority camp: free, no booking."],
  [/הכניסה בהזמנה מראש בלבד/, "חובה להזמין מקום מראש באתר רשות הטבע והגנים.", "Booking in advance on the Nature and Parks Authority website is required."],
  [/עד שעה לפני שקיעה/, "מגיעים עד שעה לפני השקיעה ויוצאים החל משעה אחרי הזריחה.", "Arrive at least an hour before sunset and leave from an hour after sunrise."],
  [/לא תתאפשר לינת קבוצות/, "בימי שיא ובחגים אין לינת קבוצות.", "No group stays on peak days and holidays."],
  [/אין כניסה לכלבים/, "אין כניסה לכלבים.", "No dogs."],
  [/כלבים מותרים/, "אפשר להביא כלבים, קשורים ברצועה.", "Dogs are welcome on a leash."],
  [/אסורה השמעת מוזיקה/, "חוף שקט: בלי מוזיקה והגברה.", "A quiet beach: no music or amplifiers."],
];

const FREE_PHOTO = /^https:\/\/(?:upload|thumb)\.wikimedia\.org\/wikipedia\/commons\//;

/** The Commons file page of an image URL (full size or thumbnail). */
function commonsPage(url) {
  const match = /\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/?]+)/.exec(url);
  return match ? `https://commons.wikimedia.org/wiki/File:${match[1]}` : null;
}

const tally = { photosKept: 0, photosDropped: 0, described: 0, undescribed: 0, directionsDropped: 0, closed: 0 };

for (const record of dataset.campsites) {
  const { id, source } = record;

  record.photos = record.photos.filter((photo) => {
    const page = FREE_PHOTO.test(photo.url) && photo.credit ? commonsPage(photo.url) : null;
    if (!page) {
      tally.photosDropped++;
      return false;
    }
    photo.pageUrl = page;
    tally.photosKept++;
    return true;
  });

  if (source.publicText) continue;

  const text = record.description?.he ?? "";
  const lines = [...(notes.notes[id] ?? [])];
  const firingZone = RULES[0][0].test(text);
  for (const [index, [pattern, he, en]] of RULES.entries()) {
    if (!pattern.test(text)) continue;
    if (index === 0 && lines.some(([note]) => note.includes("שטח אש"))) continue;
    // "Free, no booking" next to "you must arrange your visit" would mislead.
    if (firingZone && he.includes("ללא הזמנה")) lines.push(["חניון של רשות הטבע והגנים, ללא תשלום.", "A Nature and Parks Authority camp, free of charge."]);
    else lines.push([he, en]);
  }
  const capacity = /כ-([\d,]+) מקומות לינה/.exec(text);
  if (capacity) lines.push([`יש מקום לכ-${capacity[1]} איש.`, `Room for about ${capacity[1]} people.`]);

  const mapperText = source.name === "OpenStreetMap" && !source.extraSources?.length ? record.description : undefined;
  const he = [...lines.map((l) => l[0]), mapperText?.he].filter(Boolean).join("\n");
  const en = [...lines.map((l) => l[1]), mapperText?.en].filter(Boolean).join("\n");
  if (he || en) {
    record.description = { ...(he && { he }), ...(en && { en }) };
    tally.described++;
  } else {
    delete record.description;
    tally.undescribed++;
  }

  if ((record.directions?.he ?? "").length > DIRECTIONS_MAX) {
    delete record.directions;
    tally.directionsDropped++;
  }
  if (notes.priceNotes[id]) [record.pricing.note, record.pricing.noteEn] = notes.priceNotes[id];
  if (notes.hoursNotes[id]) [record.openingHours.note, record.openingHours.noteEn] = notes.hoursNotes[id];
  if (firingZone && /ללא הזמנה/.test(record.openingHours.note ?? "")) {
    record.openingHours.note = "בתיאום מראש בלבד: החניון בשטח אש. אין להגיע אחרי רדת החשכה.";
    record.openingHours.noteEn = "By prior arrangement only: the camp is in a firing zone. Don't arrive after dark.";
  }
  const closure = notes.closed[id];
  if (closure) {
    record.closed = { since: closure.since, note: { he: closure.he, en: closure.en } };
    tally.closed++;
  }
  source.publicText = true;
}

console.log(tally);
const ids = new Set(dataset.campsites.map((c) => c.id));
for (const group of ["closed", "notes", "priceNotes", "hoursNotes"])
  for (const id of Object.keys(notes[group])) if (!ids.has(id)) console.warn(`siteNotes ${group}: no campsite ${id}`);

if (!args["dry-run"]) fs.writeFileSync(CAMPSITES, JSON.stringify(dataset, null, 2) + "\n");
