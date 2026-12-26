import { useState, type FormEvent } from "react";
import { getErrorMessage } from "../api/client";
import {
    APPLICATION_STATUSES, STATUS_LABELS, type Application,
    type ApplicationStatus, type CreateApplicationInput,
} from "../types/application";

const fieldClass = "mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100";

function today() {
    const date = new Date();
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

export function ApplicationForm({ application, onSave, onCancel, busy }: {
    application?: Application;
    onSave: (input: CreateApplicationInput) => Promise<unknown>;
    onCancel: () => void;
    busy: boolean;
}) {
    const [company, setCompany] = useState(application?.company ?? "");
    const [role, setRole] = useState(application?.role ?? "");
    const [location, setLocation] = useState(application?.location ?? "");
    const [jobUrl, setJobUrl] = useState(application?.jobUrl ?? "");
    const [notes, setNotes] = useState(application?.notes ?? "");
    const [appliedAt, setAppliedAt] = useState(application?.appliedAt.slice(0, 10) ?? today());
    const [status, setStatus] = useState<ApplicationStatus>(application?.status ?? "APPLIED");
    const [error, setError] = useState("");

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setError("");
        if (!company.trim() || !role.trim()) {
            setError("Company and role are required.");
            return;
        }
        try {
            await onSave({
                company: company.trim(),
                role: role.trim(),
                location: location.trim() || null,
                jobUrl: jobUrl.trim() || null,
                notes: notes.trim() || null,
                appliedAt: application && appliedAt === application.appliedAt.slice(0, 10) ? application.appliedAt : appliedAt,
                ...(application ? {} : { status }),
            });
        } catch (error) {
            setError(getErrorMessage(error));
        }
    }

    return (
        <form onSubmit={handleSubmit} className="space-y-4">
            <fieldset disabled={busy} className="space-y-4 disabled:opacity-70">
                <label className="block text-sm font-medium">Company <span className="text-red-600">*</span>
                    <input required maxLength={200} value={company} onChange={event => setCompany(event.target.value)}
                        placeholder="e.g. Microsoft" className={fieldClass}/>
                </label>
                <label className="block text-sm font-medium">Role <span className="text-red-600">*</span>
                    <input required maxLength={200} value={role} onChange={event => setRole(event.target.value)}
                        placeholder="e.g. Software Engineer Intern" className={fieldClass}/>
                </label>
                <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block text-sm font-medium">Location
                        <input maxLength={200} value={location} onChange={event => setLocation(event.target.value)}
                            placeholder="e.g. Bengaluru" className={fieldClass}/>
                    </label>
                    <label className="block text-sm font-medium">Applied on
                        <input type="date" required value={appliedAt} onChange={event => setAppliedAt(event.target.value)} className={fieldClass}/>
                    </label>
                </div>
                {!application && (
                    <label className="block text-sm font-medium">Status
                        <select className={fieldClass} value={status} onChange={event => setStatus(event.target.value as ApplicationStatus)}>
                            {APPLICATION_STATUSES.map(value => <option key={value} value={value}>{STATUS_LABELS[value]}</option>)}
                        </select>
                    </label>
                )}
                <label className="block text-sm font-medium">Job URL
                    <input type="url" maxLength={2048} value={jobUrl} onChange={event => setJobUrl(event.target.value)}
                        placeholder="https://..." className={fieldClass}/>
                </label>
                <label className="block text-sm font-medium">Notes
                    <textarea rows={4} maxLength={10000} value={notes} onChange={event => setNotes(event.target.value)}
                        placeholder="Recruiter, requirements, or next steps" className={fieldClass}/>
                </label>
            </fieldset>
            {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button type="button" disabled={busy} onClick={onCancel}
                    className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium hover:bg-slate-50 disabled:opacity-50">Cancel</button>
                <button type="submit" disabled={busy}
                    className="rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">
                    {busy ? "Saving…" : application ? "Save changes" : "Add application"}
                </button>
            </div>
        </form>
    );
}
