import { notFound } from "next/navigation";
import { LegalDocumentContent } from "@/components/legal-document";
import { LegalReading } from "@/components/site/legal-reading";
import { CURRENT_LEGAL_DOCUMENTS, legalDocuments } from "@/lib/legal-documents";
import { getPublicDesign } from "@/lib/public-design";
import { publicMetadata } from "@/lib/public-metadata";

export const metadata = publicMetadata("Terms of Service | ShiftSentry", CURRENT_LEGAL_DOCUMENTS.terms.description, "/terms");

export default async function Page({ searchParams }: { searchParams: Promise<{ version?: string }> }) {
  const documents = legalDocuments((await searchParams).version);
  if (!documents) notFound();
  if (await getPublicDesign() === "new") return <LegalReading documents={documents} kind="terms" />;
  return <LegalDocumentContent documents={documents} kind="terms" />;
}
