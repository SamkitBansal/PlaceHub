import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, GripVertical, MapPin } from "lucide-react";
import { applicationQueryKey, createApplication, getApplications, updateStatus } from "../api/application";
import { getErrorMessage } from "../api/client";
import { APPLICATION_STATUSES, STATUS_LABELS, type ApplicationStatus } from "../types/application";
import { ApplicationForm } from "./ApplicationForm";
import { ApplicationDetails } from "./ApplicationDetails";
import { Modal } from "./Modal";

const statusColors: Record<ApplicationStatus, string> = {
    APPLIED: "bg-blue-500", SHORTLISTED: "bg-violet-500", ASSESSMENT: "bg-amber-500",
    INTERVIEW: "bg-indigo-500", OFFER: "bg-teal-500", ACCEPTED: "bg-green-600",
    REJECTED: "bg-red-500", WITHDRAWN: "bg-slate-400",
};

const dateFormatter = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });

export function ApplicationBoard({ userId }: { userId: string }) {
    const queryClient = useQueryClient();
    const queryKey = applicationQueryKey(userId);
    const query = useQuery({ queryKey, queryFn: getApplications, retry: false });
    const [showCreate, setShowCreate] = useState(false);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [draggedId, setDraggedId] = useState<string | null>(null);
    const [dropStatus, setDropStatus] = useState<ApplicationStatus | null>(null);
    const refresh = () => queryClient.invalidateQueries({ queryKey });

    const createMutation = useMutation({
        mutationFn: createApplication,
        onSuccess: async () => { await refresh(); setShowCreate(false); },
    });
    const statusMutation = useMutation({
        mutationFn: ({ id, status }: { id: string; status: ApplicationStatus }) => updateStatus(id, status),
        onSettled: refresh,
    });
    const applications = query.data ?? [];

    function moveApplication(id: string, status: ApplicationStatus) {
        const application = applications.find(item => item.id === id);
        if (!application || application.status === status || statusMutation.isPending) return;
        statusMutation.mutate({ id, status });
    }

    return (
        <section className="mt-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">Applications</h1>
                    <p className="mt-1 text-sm text-slate-500">{query.data ? `${applications.length} ${applications.length === 1 ? "application" : "applications"} · ` : ""}Track your progress across every stage.</p>
                </div>
                <button onClick={() => setShowCreate(true)}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-800">
                    <Plus size={18}/> Add application
                </button>
            </div>
            {statusMutation.error && (
                <div role="alert" className="mt-4 flex items-center justify-between gap-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">
                    <span>{getErrorMessage(statusMutation.error)}</span>
                    <button className="font-medium underline" onClick={() => statusMutation.reset()}>Dismiss</button>
                </div>
            )}
            {query.isPending ? (
                <div className="mt-8 rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Loading applications…</div>
            ) : query.isError ? (
                <div className="mt-8 rounded-xl border border-red-200 bg-white p-6">
                    <p role="alert" className="text-sm text-red-700">{getErrorMessage(query.error)}</p>
                    <button onClick={() => void query.refetch()} className="mt-3 text-sm font-semibold text-blue-700">Try again</button>
                </div>
            ) : (
                <>
                    <p className="mt-6 text-xs text-slate-500">Drag cards between stages or use the status menu on a card.</p>
                    <div className="mt-3 overflow-x-auto rounded-xl pb-5" aria-label="Application Kanban board">
                        <div className="flex w-max min-w-full items-stretch gap-3">
                            {APPLICATION_STATUSES.map(status => {
                                const items = applications.filter(item => item.status === status);
                                return (
                                    <section
                                        key={status}
                                        aria-label={STATUS_LABELS[status]}
                                        onDragOver={event => {
                                            if (!draggedId || statusMutation.isPending) return;
                                            event.preventDefault();
                                            event.dataTransfer.dropEffect = "move";
                                            setDropStatus(status);
                                        }}
                                        onDragLeave={event => {
                                            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropStatus(null);
                                        }}
                                        onDrop={event => {
                                            event.preventDefault();
                                            if (draggedId) moveApplication(draggedId, status);
                                            setDraggedId(null);
                                            setDropStatus(null);
                                        }}
                                        className={`min-h-[390px] w-[260px] shrink-0 rounded-xl border p-3 transition-colors ${dropStatus === status ? "border-blue-500 bg-blue-50" : "border-slate-200 bg-slate-100/70"}`}
                                    >
                                        <div className="flex items-center gap-2 px-1 pb-3 pt-1">
                                            <span className={`h-2.5 w-2.5 rounded-full ${statusColors[status]}`}/>
                                            <h2 className="text-sm font-semibold text-slate-800">{STATUS_LABELS[status]}</h2>
                                            <span className="ml-auto rounded-md bg-white px-2 py-0.5 text-xs font-medium text-slate-500">{items.length}</span>
                                        </div>
                                        <div className="space-y-2.5">
                                            {items.length === 0 && <p className="rounded-lg border border-dashed border-slate-300 py-5 text-center text-xs text-slate-500">No applications</p>}
                                            {items.map(application => (
                                                <article
                                                    key={application.id}
                                                    draggable={!statusMutation.isPending}
                                                    onDragStart={event => {
                                                        event.dataTransfer.effectAllowed = "move";
                                                        event.dataTransfer.setData("text/plain", application.id);
                                                        setDraggedId(application.id);
                                                    }}
                                                    onDragEnd={() => { setDraggedId(null); setDropStatus(null); }}
                                                    className={`rounded-lg border border-slate-200 bg-white p-3 shadow-sm ${draggedId === application.id ? "opacity-50" : ""}`}
                                                >
                                                    <button onClick={() => setSelectedId(application.id)} className="flex w-full items-start justify-between gap-2 text-left hover:text-blue-700">
                                                        <span className="min-w-0">
                                                            <span className="block break-words text-sm font-semibold">{application.company}</span>
                                                            <span className="mt-1 block break-words text-sm text-slate-600">{application.role}</span>
                                                        </span>
                                                        <GripVertical size={16} className="shrink-0 cursor-grab text-slate-400" aria-hidden/>
                                                    </button>
                                                    {application.location && <p className="mt-3 flex items-start gap-1.5 break-words text-xs text-slate-500"><MapPin size={13} className="mt-0.5 shrink-0"/>{application.location}</p>}
                                                    <p className="mt-2 text-xs text-slate-500">Applied {dateFormatter.format(new Date(application.appliedAt))}</p>
                                                    <select
                                                        aria-label={`Status for ${application.company}, ${application.role}`}
                                                        disabled={statusMutation.isPending}
                                                        value={application.status}
                                                        onChange={event => moveApplication(application.id, event.target.value as ApplicationStatus)}
                                                        className="mt-3 w-full rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-60"
                                                    >
                                                        {APPLICATION_STATUSES.map(value => <option key={value} value={value}>{STATUS_LABELS[value]}</option>)}
                                                    </select>
                                                </article>
                                            ))}
                                        </div>
                                    </section>
                                );
                            })}
                        </div>
                    </div>
                </>
            )}
            {showCreate && (
                <Modal title="Add application" onClose={() => setShowCreate(false)} busy={createMutation.isPending}>
                    <ApplicationForm onSave={input => createMutation.mutateAsync(input)} onCancel={() => setShowCreate(false)} busy={createMutation.isPending}/>
                </Modal>
            )}
            {selectedId && <ApplicationDetails key={selectedId} id={selectedId} userId={userId} onClose={() => setSelectedId(null)}/>}
        </section>
    );
}
