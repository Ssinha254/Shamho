import * as XLSX from "xlsx";
import type { Member } from "../types";

export type MemberImport = {
  member_code: string;
  name: string;
  mobile: string;
  village: string;
  member_type: Member["member_type"];
  shares: number;
  credit_limit: number;
  outstanding: number;
};

const columns = {
  member_code: ["Member Code", "Code"],
  name: ["Member Name", "Name"],
  mobile: ["Mobile"],
  village: ["Village"],
  member_type: ["Member Type", "Type"],
  shares: ["Shares", "Share Count"],
  credit_limit: ["Credit Limit"],
  outstanding: ["Outstanding", "Outstanding Amount"],
} satisfies Record<keyof MemberImport, string[]>;

const normalizeHeader = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

export const downloadMemberTemplate = () => {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([Object.values(columns).map(([header]) => header)]);
  sheet["!cols"] = Object.values(columns).map(() => ({ wch: 20 }));
  XLSX.utils.book_append_sheet(workbook, sheet, "Members");
  XLSX.writeFile(workbook, "members-import-template.xlsx");
};

export const readMemberWorkbook = async (file: Blob) => {
  const workbook = XLSX.read(await file.arrayBuffer());
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet?.["!ref"]) throw new Error("The first worksheet is empty.");

  const range = XLSX.utils.decode_range(sheet["!ref"]);
  const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, raw: false, defval: "" });
  const headerIndex = rows.findIndex((row) => row.some((value) => value.trim()));
  if (headerIndex < 0) throw new Error("The first worksheet is empty.");

  const headers = rows[headerIndex].map(normalizeHeader);
  const positions = Object.fromEntries(
    Object.entries(columns).map(([key, labels]) => [
      key,
      headers.findIndex((header) => labels.some((label) => normalizeHeader(label) === header)),
    ]),
  );
  if (positions.member_code < 0 || positions.name < 0) {
    throw new Error("The first worksheet needs Member Code and Member Name columns.");
  }

  const members: MemberImport[] = [];
  const errors: string[] = [];
  const codes = new Set<string>();

  for (const [index, row] of rows.entries()) {
    if (index <= headerIndex || !row.some((value) => value.trim())) continue;
    const rowNumber = range.s.r + index + 1;
    const value = (key: keyof MemberImport) => row[positions[key]]?.trim() ?? "";
    const number = (key: "shares" | "credit_limit" | "outstanding") => {
      const column = positions[key];
      const cell = column < 0 ? undefined : sheet[XLSX.utils.encode_cell({
        r: rowNumber - 1,
        c: range.s.c + column,
      })];
      const text = value(key);
      const amount = cell?.t === "n" ? cell.v : text ? Number(text) : 0;
      if (!Number.isFinite(amount) || (key === "shares" && !Number.isSafeInteger(amount))) {
        throw new Error(`${columns[key][0]} must be ${key === "shares" ? "a whole number" : "a number"}.`);
      }
      return amount as number;
    };

    try {
      const member_code = value("member_code");
      const name = value("name");
      if (!member_code || !name) throw new Error("Member Code and Member Name are required.");
      if (codes.has(member_code)) throw new Error(`Duplicate member code ${member_code}.`);

      const member_type = value("member_type").toUpperCase() || "SMALL";
      if (member_type !== "SMALL" && member_type !== "MEDIUM" && member_type !== "LARGE") {
        throw new Error("Member Type must be SMALL, MEDIUM, or LARGE.");
      }

      members.push({
        member_code,
        name,
        mobile: value("mobile"),
        village: value("village"),
        member_type,
        shares: number("shares"),
        credit_limit: number("credit_limit"),
        outstanding: number("outstanding"),
      });
      codes.add(member_code);
    } catch (error) {
      errors.push(`Row ${rowNumber}: ${(error as Error).message}`);
    }
  }

  if (!members.length && !errors.length) throw new Error("The workbook has no member rows.");
  return { members, errors };
};
