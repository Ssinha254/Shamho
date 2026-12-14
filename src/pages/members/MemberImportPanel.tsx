import { useState } from "react";
import { membersService } from "../../services/members.service";
import { downloadMemberTemplate, readMemberWorkbook } from "../../utils/member-import";

export const MemberImportPanel = ({
  existingCodes,
  onImported,
  onClose,
}: {
  existingCodes: string[];
  onImported: (count: number) => void;
  onClose: () => void;
}) => {
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  return (
    <form
      className="card space-y-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!file || busy) return;
        setBusy(true);
        setErrors([]);
        try {
          const result = await readMemberWorkbook(file);
          const existing = new Set(existingCodes);
          const duplicates = result.members
            .filter((member) => existing.has(member.member_code))
            .map((member) => `Member code ${member.member_code} already exists.`);
          if (result.errors.length || duplicates.length) {
            setErrors([...result.errors, ...duplicates]);
            return;
          }

          await membersService.importMembers(result.members);
          onImported(result.members.length);
        } catch (error) {
          const failure = error as { code?: string; message?: string; details?: string };
          setErrors([
            failure.code === "23505"
              ? `A member code already exists. ${failure.details ?? ""}`.trim()
              : failure.message || "The workbook could not be imported.",
          ]);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2 className="text-lg font-semibold">Import members from Excel</h2>
      <p className="text-sm text-text-secondary">
        Use the first worksheet with Member Code and Member Name columns. Use the template for optional fields.
      </p>
      <button type="button" className="btn-secondary" onClick={downloadMemberTemplate}>
        Download template
      </button>
      <div>
        <label className="mb-2 block text-sm font-medium" htmlFor="members-workbook">Excel workbook</label>
        <input
          id="members-workbook"
          className="input-field"
          type="file"
          accept=".xlsx,.xls"
          required
          disabled={busy}
          onChange={(event) => {
            setFile(event.target.files?.[0]);
            setErrors([]);
          }}
        />
      </div>
      {errors.length > 0 && (
        <div role="alert" className="text-sm text-danger">
          <p>No members were imported. Fix these issues and try again.</p>
          <ul className="mt-2 max-h-40 list-disc overflow-y-auto pl-5">
            {errors.map((message, index) => <li key={index}>{message}</li>)}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn-primary" disabled={!file || busy}>
          {busy ? "Importing…" : "Import members"}
        </button>
        <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>
          Cancel
        </button>
      </div>
    </form>
  );
};
