export const employmentDocumentTypes = [
  "JOB_DESCRIPTION",
  "EMPLOYMENT_AGREEMENT",
] as const;

export type EmploymentDocumentType =
  (typeof employmentDocumentTypes)[number];

export type EmploymentDocumentTemplateInput = {
  documentType: EmploymentDocumentType;
  title: string;
  content: string;
};

export const defaultEmploymentDocumentTemplates: EmploymentDocumentTemplateInput[] = [
  {
    documentType: "JOB_DESCRIPTION",
    title: "Job Description - Draft",
    content: `JOB DESCRIPTION - DRAFT

Employee: {{employee_name}}
Staff ID: {{staff_id}}
Job title: {{job_title}}
Department: {{department}}
Reports to: {{manager_name}}
Employment type: {{employment_type}}
Joining date: {{joining_date}}

Role purpose:
{{role_purpose}}

Responsibilities:
{{responsibilities}}

Required qualifications and skills:
{{requirements}}

Performance measures:
{{performance_measures}}

Acknowledgment:
Employee signature: ____________________    Date: ______________
Employer representative: ________________    Date: ______________`,
  },
  {
    documentType: "EMPLOYMENT_AGREEMENT",
    title: "Employment Agreement - Draft, Unsigned",
    content: `EMPLOYMENT AGREEMENT - DRAFT, UNSIGNED

Employer legal name: {{employer_legal_name}}
Employer address: {{employer_address}}
Employee full name: {{employee_name}}
Staff ID: {{staff_id}}
Job title: {{job_title}}
Department: {{department}}
Reports to: {{manager_name}}
Employment type: {{employment_type}}
Start date: {{joining_date}}

Contract duration or end date:
{{contract_duration}}

Compensation:
{{compensation}}

Working hours and schedule:
{{working_hours}}

Probation terms:
{{probation_terms}}

Leave and benefits:
{{leave_and_benefits}}

Notice and termination terms:
{{notice_and_termination_terms}}

Other employer-approved terms:
{{other_terms}}

This is an unsigned draft. It is not complete until the employer-approved terms
are entered, reviewed, and signed by the relevant parties.

Employee signature: ____________________    Date: ______________
Employer representative: ________________    Date: ______________`,
  },
];

export function fillEmployeeDocumentFields(
  content: string,
  employee: {
    fullName: string;
    staffId: string;
    jobTitle: string;
    joiningDate: Date;
    employmentType: string;
    department: { name: string };
    manager: { fullName: string } | null;
  }
) {
  const values: Record<string, string> = {
    employee_name: employee.fullName,
    staff_id: employee.staffId,
    job_title: employee.jobTitle,
    department: employee.department.name,
    manager_name: employee.manager?.fullName ?? "Not assigned",
    employment_type: employee.employmentType.replaceAll("_", " "),
    joining_date: employee.joiningDate.toISOString().slice(0, 10),
  };

  return content.replace(/\{\{([a-z0-9_]+)\}\}/gi, (token, key: string) =>
    values[key.toLowerCase()] ?? token
  );
}

export function hasUnresolvedEmploymentDocumentFields(content: string) {
  return /\{\{[a-z0-9_]+\}\}/i.test(content);
}
