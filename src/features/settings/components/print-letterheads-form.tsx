"use client";

import { Loader2 } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { updatePrintLetterheadsAction } from "@/features/settings/actions/company.actions";
import {
  LETTERHEAD_VARIANT_LABELS,
  LETTERHEAD_VARIANTS,
  letterheadVariantSchema,
  PRINT_DOCUMENT_LABELS,
  PRINT_DOCUMENTS,
  type LetterheadAssignments,
  type PrintDocument,
} from "@/features/tenants/types/print-letterheads";
import {
  DOCUMENT_HEADER_COMPANY_NAME_MAX_LENGTH,
  DOCUMENT_HEADER_MAX_LENGTH,
  DOCUMENT_HEADER_MAX_LINES,
} from "@/features/tenants/types/tenant-branding";
import { processBrandImage } from "@/utils/process-brand-image";

interface PrintLetterheadsFormProps {
  initialValues: {
    documentHeader: string;
    documentHeaderCompanyName: string;
    secondDocumentHeader: string;
    secondDocumentHeaderCompanyName: string;
    secondLetterheadLogo: string | null;
    assignments: LetterheadAssignments;
  };
  /** Header 1 always prints the company logo; Header 2 falls back to it. */
  companyLogo: string | null;
  companyName: string;
  canEdit: boolean;
}

const LINES_PLACEHOLDER = "Street, city, postal code, country\nTel. No.: … / Fax No.: …";

export function PrintLetterheadsForm({
  initialValues,
  companyLogo,
  companyName,
  canEdit,
}: PrintLetterheadsFormProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [documentHeader, setDocumentHeader] = useState(initialValues.documentHeader);
  const [documentHeaderCompanyName, setDocumentHeaderCompanyName] = useState(
    initialValues.documentHeaderCompanyName,
  );
  const [secondDocumentHeader, setSecondDocumentHeader] = useState(initialValues.secondDocumentHeader);
  const [secondDocumentHeaderCompanyName, setSecondDocumentHeaderCompanyName] = useState(
    initialValues.secondDocumentHeaderCompanyName,
  );
  const [secondLogo, setSecondLogo] = useState(initialValues.secondLetterheadLogo);
  const [assignments, setAssignments] = useState(initialValues.assignments);
  const [error, setError] = useState<string | null>(null);
  const [logoPending, setLogoPending] = useState(false);
  const [pending, startTransition] = useTransition();

  const disabled = !canEdit || pending || logoPending;

  async function onLogoSelect(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !canEdit) return;

    setLogoPending(true);
    try {
      setSecondLogo(await processBrandImage(file));
    } catch (uploadError) {
      toast.error("Could not use this logo", {
        description: uploadError instanceof Error ? uploadError.message : "Failed to process image.",
      });
    } finally {
      setLogoPending(false);
    }
  }

  function onAssign(document: PrintDocument, value: string) {
    const parsed = letterheadVariantSchema.safeParse(value);
    if (!parsed.success) return;
    setAssignments((current) => ({ ...current, [document]: parsed.data }));
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    startTransition(async () => {
      const result = await updatePrintLetterheadsAction({
        documentHeader,
        documentHeaderCompanyName,
        secondDocumentHeader,
        secondDocumentHeaderCompanyName,
        secondLetterheadLogo: secondLogo,
        assignments,
      });
      if ("error" in result && result.error) {
        setError(result.error);
        toast.error("Could not save document headers", { description: result.error });
        return;
      }
      toast.success("Document headers saved");
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-8">
      <div className="grid gap-6 lg:grid-cols-2">
        <fieldset className="space-y-4" disabled={disabled}>
          <legend className="text-sm font-semibold">{LETTERHEAD_VARIANT_LABELS.PRIMARY}</legend>
          <LogoPreview logo={companyLogo} companyName={companyName} />
          <p className="text-xs text-muted-foreground">Uses the company logo above.</p>
          <HeaderCompanyNameField
            id="document-header-company-name"
            value={documentHeaderCompanyName}
            onChange={setDocumentHeaderCompanyName}
            invalid={Boolean(error)}
          />
          <HeaderLinesField
            id="document-header"
            value={documentHeader}
            onChange={setDocumentHeader}
            invalid={Boolean(error)}
          />
        </fieldset>

        <fieldset className="space-y-4" disabled={disabled}>
          <legend className="text-sm font-semibold">{LETTERHEAD_VARIANT_LABELS.SECONDARY}</legend>
          <div className="flex flex-wrap items-center gap-4">
            <LogoPreview logo={secondLogo ?? companyLogo} companyName={companyName} />
            {canEdit ? (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                  className="sr-only"
                  onChange={onLogoSelect}
                  aria-label="Header 2 logo"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  {logoPending ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Processing…
                    </>
                  ) : (
                    "Upload logo"
                  )}
                </Button>
                {secondLogo ? (
                  <Button type="button" variant="ghost" size="sm" onClick={() => setSecondLogo(null)}>
                    Use company logo
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">
            {secondLogo
              ? "Uses its own logo. JPEG, PNG, or WebP up to 512 KB."
              : "Uses the company logo until you upload one."}
          </p>
          <HeaderCompanyNameField
            id="second-document-header-company-name"
            value={secondDocumentHeaderCompanyName}
            onChange={setSecondDocumentHeaderCompanyName}
            invalid={Boolean(error)}
          />
          <HeaderLinesField
            id="second-document-header"
            value={secondDocumentHeader}
            onChange={setSecondDocumentHeader}
            invalid={Boolean(error)}
          />
        </fieldset>
      </div>

      <fieldset className="space-y-3" disabled={disabled}>
        <legend className="text-sm font-semibold">Header per document</legend>
        <p className="text-xs text-muted-foreground">
          Header 2 prints only once it has a company name, lines or its own logo; until then these
          documents use Header 1.
        </p>
        <ul className="divide-y rounded-md border">
          {PRINT_DOCUMENTS.map((document) => {
            const { label, hint } = PRINT_DOCUMENT_LABELS[document];
            const triggerId = `letterhead-${document}`;
            return (
              <li
                key={document}
                className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <Label htmlFor={triggerId}>{label}</Label>
                  <p className="text-xs text-muted-foreground">{hint}</p>
                </div>
                <Select value={assignments[document]} onValueChange={(value) => onAssign(document, value)}>
                  <SelectTrigger id={triggerId} className="w-full sm:w-40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LETTERHEAD_VARIANTS.map((variant) => (
                      <SelectItem key={variant} value={variant}>
                        {LETTERHEAD_VARIANT_LABELS[variant]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </li>
            );
          })}
        </ul>
      </fieldset>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      {canEdit ? (
        <Button type="submit" disabled={disabled}>
          {pending ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              Saving…
            </>
          ) : (
            "Save headers"
          )}
        </Button>
      ) : (
        <p className="text-sm text-muted-foreground">
          Contact a tenant administrator to update the document headers.
        </p>
      )}
    </form>
  );
}

function LogoPreview({ logo, companyName }: { logo: string | null; companyName: string }) {
  return (
    <div className="flex h-16 w-44 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted/40 px-2">
      {logo ? (
        <Image
          src={logo}
          alt={`${companyName} logo`}
          width={176}
          height={64}
          className="max-h-14 w-auto object-contain"
          unoptimized
        />
      ) : (
        <span className="truncate text-sm font-semibold">{companyName}</span>
      )}
    </div>
  );
}

function HeaderCompanyNameField({
  id,
  value,
  onChange,
  invalid,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  invalid: boolean;
}) {
  const hintId = `${id}-hint`;
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>Company name</Label>
      <Input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={DOCUMENT_HEADER_COMPANY_NAME_MAX_LENGTH}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={hintId}
      />
      <p id={hintId} className="text-xs text-muted-foreground">
        Printed in bold above the lines, and used as the company name in the document text.
      </p>
    </div>
  );
}

function HeaderLinesField({
  id,
  value,
  onChange,
  invalid,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  invalid: boolean;
}) {
  const hintId = `${id}-hint`;
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>Address and contact lines</Label>
      <Textarea
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={DOCUMENT_HEADER_MAX_LINES}
        maxLength={DOCUMENT_HEADER_MAX_LENGTH}
        placeholder={LINES_PLACEHOLDER}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={hintId}
      />
      <p id={hintId} className="text-xs text-muted-foreground">
        Printed beside the logo. One line per row, up to {DOCUMENT_HEADER_MAX_LINES} lines.
      </p>
    </div>
  );
}
