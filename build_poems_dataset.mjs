import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve("C:/Users/later/OneDrive/Root/Dhyanam_Codex/KDDB/Database/application");
const DATABASE_DIR = path.dirname(ROOT);
const CSV_FILE = path.join(DATABASE_DIR, "parsed_texts.csv");
const OUTPUT_FILE = path.join(ROOT, "poems_dataset.json");

const markerRe = /^\$:\s*(.+?)\s*$/;
const timestampRe = /^\d{4}(?:-\d{2}(?:-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2})?)?)?)?$/;
const wordRe = /\b[\p{L}\p{N}_'-]+\b/gu;

function readText(filePath) {
  return fs.readFileSync(filePath, "utf8");
}

function wordCount(text) {
  return text.match(wordRe)?.length ?? 0;
}

function cleanTitle(line) {
  return line.replace(/^#+/, "").trim() || "Unnamed";
}

function deriveTitle(lines) {
  const nonEmpty = lines.map((line) => line.trim()).filter(Boolean);
  if (!nonEmpty.length) {
    return "Unnamed";
  }
  const lineCount = nonEmpty.length >= 5 ? 5 : Math.min(7, nonEmpty.length);
  return nonEmpty.slice(0, lineCount).join(" ");
}

function parseEntry(filePath, category, rawLines) {
  const lines = rawLines.map((line) => line.replace(/\r$/, ""));
  const meaningful = lines.map((line) => line.trim()).filter(Boolean);

  if (!meaningful.length) {
    throw new Error(`Incomplete entry in ${path.basename(filePath)} for category ${category}`);
  }

  let timestamp = null;
  let contentStartIndex = 0;

  if (timestampRe.test(meaningful[0])) {
    timestamp = meaningful[0];
    contentStartIndex = 1;
  }

  let titleLine = null;
  let title = "Unnamed";
  if (meaningful[contentStartIndex]?.startsWith("#")) {
    titleLine = meaningful[contentStartIndex];
    title = cleanTitle(titleLine);
    contentStartIndex += 1;
  } else {
    title = deriveTitle(meaningful.slice(contentStartIndex));
  }

  let bodyStarted = false;
  const bodyLines = [];

  for (const originalLine of lines) {
    const stripped = originalLine.trim();
    if (!bodyStarted) {
      if (timestamp !== null && stripped === timestamp) {
        continue;
      }
      if (titleLine !== null && stripped === titleLine) {
        bodyStarted = true;
        continue;
      }
      if (titleLine === null) {
        bodyStarted = true;
      } else {
        continue;
      }
    }
    bodyLines.push(originalLine);
  }

  const body = bodyLines.join("\n").trim();
  return {
    t_name: title,
    toc: timestamp,
    twc: wordCount(body),
    tpath: filePath,
    tcat: category.trim(),
    body,
  };
}

function parseFile(filePath) {
  const entries = [];
  const lines = readText(filePath).split(/\n/);
  let currentCategory = null;
  let buffer = [];

  for (const line of lines) {
    const markerMatch = line.trim().match(markerRe);
    if (markerMatch) {
      const category = markerMatch[1].trim();
      if (currentCategory === null) {
        currentCategory = category;
        buffer = [];
      } else if (category === currentCategory) {
        entries.push(parseEntry(filePath, currentCategory, buffer));
        currentCategory = null;
        buffer = [];
      } else {
        throw new Error(
          `Mismatched closing marker in ${path.basename(filePath)}: opened ${currentCategory}, closed ${category}`,
        );
      }
      continue;
    }

    if (currentCategory !== null) {
      buffer.push(line);
    }
  }

  if (currentCategory !== null) {
    throw new Error(`Unclosed marker in ${path.basename(filePath)} for category ${currentCategory}`);
  }

  return entries;
}

function parseCsv(text) {
  const rows = [];
  let field = "";
  let row = [];
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const nextChar = text[index + 1];

    if (char === "\"") {
      if (inQuotes && nextChar === "\"") {
        field += "\"";
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === "," && !inQuotes) {
      row.push(field);
      field = "";
      continue;
    }

    if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && nextChar === "\n") {
        index += 1;
      }
      row.push(field);
      field = "";
      if (row.some((value) => value.length > 0)) {
        rows.push(row);
      }
      row = [];
      continue;
    }

    field += char;
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  const [header, ...dataRows] = rows;
  return dataRows.map((values) => {
    const record = {};
    header.forEach((key, index) => {
      record[key] = values[index] ?? "";
    });
    return record;
  });
}

function normalize(value) {
  return (value ?? "").trim().toLocaleLowerCase();
}

function previewLines(body, count = 3) {
  return body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, count)
    .join(" / ");
}

function buildDataset() {
  const rows = parseCsv(readText(CSV_FILE));
  const txtFiles = fs
    .readdirSync(DATABASE_DIR, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".txt"))
    .map((entry) => path.join(DATABASE_DIR, entry.name))
    .sort((left, right) => left.localeCompare(right));

  const exactIndex = new Map();
  const fallbackIndex = new Map();

  for (const txtFile of txtFiles) {
    for (const entry of parseFile(txtFile)) {
      const exactKey = [
        normalize(entry.t_name),
        normalize(entry.toc),
        normalize(entry.tcat),
        path.basename(txtFile).toLocaleLowerCase(),
      ].join("|");
      const fallbackKey = [
        normalize(entry.toc),
        normalize(entry.tcat),
        path.basename(txtFile).toLocaleLowerCase(),
      ].join("|");

      if (!exactIndex.has(exactKey)) {
        exactIndex.set(exactKey, []);
      }
      if (!fallbackIndex.has(fallbackKey)) {
        fallbackIndex.set(fallbackKey, []);
      }

      exactIndex.get(exactKey).push(entry);
      fallbackIndex.get(fallbackKey).push(entry);
    }
  }

  const poems = rows.map((row) => {
    const sourceName = path.basename(row.tpath).toLocaleLowerCase();
    const exactKey = [
      normalize(row.t_name),
      normalize(row.toc === "null" ? "" : row.toc),
      normalize(row.tcat),
      sourceName,
    ].join("|");
    const fallbackKey = [
      normalize(row.toc === "null" ? "" : row.toc),
      normalize(row.tcat),
      sourceName,
    ].join("|");

    const exactMatches = exactIndex.get(exactKey) ?? [];
    const fallbackMatches = fallbackIndex.get(fallbackKey) ?? [];
    const entry = exactMatches.shift() ?? fallbackMatches.shift();

    if (!entry) {
      throw new Error(`Could not match CSV row to source text: ${JSON.stringify(row)}`);
    }

    return {
      id: row.UTID,
      title: entry.t_name,
      date: row.toc === "null" ? null : row.toc,
      wordCount: Number(row.twc) || entry.twc,
      category: entry.tcat,
      sourceName: path.basename(entry.tpath),
      body: entry.body,
      preview: previewLines(entry.body),
    };
  });

  const dated = poems
    .filter((poem) => poem.date)
    .sort((left, right) => left.date.localeCompare(right.date) || left.id.localeCompare(right.id));
  const undated = poems.filter((poem) => !poem.date).sort((left, right) => left.id.localeCompare(right.id));
  const sortedPoems = [...dated, ...undated];

  return {
    title: "KDDB Poetry Viewer",
    description: "Static browser dataset generated from parsed_texts.csv and poem source files.",
    totalPoems: sortedPoems.length,
    categories: [...new Set(sortedPoems.map((poem) => poem.category))].sort(),
    poems: sortedPoems,
  };
}

const dataset = buildDataset();
fs.writeFileSync(OUTPUT_FILE, `${JSON.stringify(dataset, null, 2)}\n`, "utf8");
console.log(`Wrote ${dataset.totalPoems} poems to ${OUTPUT_FILE}`);
