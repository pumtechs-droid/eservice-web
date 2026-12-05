"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { employmentDocumentTypes } from "@/lib/employment-documents";
import type {
  EmploymentDocumentTemplateInput,
  EmploymentDocumentType,
} from "@/lib/employment-documents";
import styles from "./onboarding.module.css";

type EmployeeOption = {
  id: string;
  fullName: string;
  staffId: string;
  email: string | null;
};

type DocumentSummary = {
  id: string;
  title: string;
  documentType: EmploymentDocumentType;
  deliveryStatus: string;
  createdAt: string;
  employee: { fullName: string; staffId: string };
};

type Props = {
  templates: EmploymentDocumentTemplateInput[];
  employees: EmployeeOption[];
  documents: DocumentSummary[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEmploymentDocumentType(
  value: string
): value is EmploymentDocumentType {
  return employmentDocumentTypes.some((documentType) => documentType === value);
}

export default function OnboardingDocuments({
  templates: initialTemplates,
  employees,
  documents,
}: Props) {
  const router = useRouter();
  const [templates, setTemplates] = useState(initialTemplates);
  const [employeeId, setEmployeeId] = useState(employees[0]?.id ?? "");
  const [documentType, setDocumentType] =
    useState<EmploymentDocumentType>("JOB_DESCRIPTION");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  function updateTemplate(
    type: EmploymentDocumentType,
    field: "title" | "content",
    value: string
  ) {
    setTemplates((current) =>
      current.map((template) =>
        template.documentType === type ? { ...template, [field]: value } : template
      )
    );
  }

  async function saveTemplates() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/hr/document-templates", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ templates }),
      });
      const result: unknown = await response.json();
      if (
        !response.ok ||
        !isRecord(result) ||
        result.success !== true ||
        typeof result.message !== "string"
      ) {
        throw new Error(
          isRecord(result) && typeof result.message === "string"
            ? result.message
            : "Unable to save HR document templates."
        );
      }
      setMessage(result.message);
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to save HR document templates."
      );
    } finally {
      setBusy(false);
    }
  }

  async function createDocument() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/hr/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ employeeId, documentType }),
      });
      const result: unknown = await response.json();
      if (
        !response.ok ||
        !isRecord(result) ||
        result.success !== true ||
        !isRecord(result.document) ||
        typeof result.document.id !== "string"
      ) {
        throw new Error(
          isRecord(result) && typeof result.message === "string"
            ? result.message
            : "Unable to create the employee document."
        );
      }
      router.push(`/admin/hr/documents/${result.document.id}`);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to create the employee document."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.content}>
      <section className={styles.panel}>
        <header className={styles.panelHeader}>
          <div>
            <p className={styles.eyebrow}>EDITABLE TEMPLATES</p>
            <h2>Job description and employment agreement</h2>
          </div>
          <p className={styles.notice}>
            Both templates are drafts. No compensation, working hours, duration,
            or legal terms are prefilled.
          </p>
        </header>

        <div className={styles.templateGrid}>
          {templates.map((template) => (
            <fieldset className={styles.template} key={template.documentType}>
              <legend>
                {template.documentType === "JOB_DESCRIPTION"
                  ? "Job description"
                  : "Employment agreement"}
              </legend>
              <label>
                Document title
                <input
                  value={template.title}
                  maxLength={120}
                  onChange={(event) =>
                    updateTemplate(
                      template.documentType,
                      "title",
                      event.target.value
                    )
                  }
                />
              </label>
              <label>
                Template content
                <textarea
                  value={template.content}
                  maxLength={40_000}
                  rows={18}
                  onChange={(event) =>
                    updateTemplate(
                      template.documentType,
                      "content",
                      event.target.value
                    )
                  }
                />
              </label>
            </fieldset>
          ))}
        </div>

        <p className={styles.help}>
          Employee fields such as <code>{"{{employee_name}}"}</code> are filled
          automatically. Other <code>{"{{placeholders}}"}</code> must be
          replaced with employer-approved content before the document can be
          emailed.
        </p>
        <div className={styles.actions}>
          <button type="button" onClick={() => void saveTemplates()} disabled={busy}>
            {busy ? "Saving..." : "Save templates"}
          </button>
          <Link href="/admin/hr">Back to HR dashboard</Link>
        </div>
        {error && <p className={styles.error} role="alert">{error}</p>}
        {message && <p className={styles.success} role="status">{message}</p>}
      </section>

      <section className={styles.panel}>
        <header className={styles.panelHeader}>
          <div>
            <p className={styles.eyebrow}>EMPLOYEE ONBOARDING</p>
            <h2>Create a draft document</h2>
          </div>
          <p className={styles.notice}>
            Drafts can be created for pending hires and employees without an
            email. Email delivery requires a valid employee address.
          </p>
        </header>
        <div className={styles.generateForm}>
          <label>
            Employee
            <select
              value={employeeId}
              onChange={(event) => setEmployeeId(event.target.value)}
              disabled={!employees.length}
            >
              {employees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.fullName} ({employee.staffId})
                  {employee.email ? "" : " - no email"}
                </option>
              ))}
            </select>
          </label>
          <label>
            Document type
            <select
              value={documentType}
              onChange={(event) =>
                isEmploymentDocumentType(event.target.value) &&
                setDocumentType(event.target.value)
              }
            >
              <option value="JOB_DESCRIPTION">Job description</option>
              <option value="EMPLOYMENT_AGREEMENT">Employment agreement</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => void createDocument()}
            disabled={busy || !employees.length}
          >
            Create unsigned draft
          </button>
        </div>
        {!employees.length && (
          <p className={styles.help}>Register an employee before creating a document.</p>
        )}
      </section>

      <section className={styles.panel}>
        <header className={styles.panelHeader}>
          <div>
            <p className={styles.eyebrow}>RECENT DOCUMENTS</p>
            <h2>Draft and delivery status</h2>
          </div>
        </header>
        {documents.length ? (
          <div className={styles.documentList}>
            {documents.map((document) => (
              <article className={styles.documentRow} key={document.id}>
                <div>
                  <strong>{document.title}</strong>
                  <span>
                    {document.employee.fullName} ({document.employee.staffId})
                    {" | "}
                    {document.documentType.replaceAll("_", " ")}
                  </span>
                  <small>
                    {new Date(document.createdAt).toLocaleDateString("en-KE")}
                  </small>
                </div>
                <span className={styles.status}>
                  {document.deliveryStatus.replaceAll("_", " ")}
                </span>
                <Link href={`/admin/hr/documents/${document.id}`}>Open document</Link>
              </article>
            ))}
          </div>
        ) : (
          <p className={styles.help}>No onboarding documents have been created.</p>
        )}
      </section>
    </div>
  );
}
