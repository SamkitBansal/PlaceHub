import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  applicationQueryKey,
  deleteApplication,
  getApplicationById,
  updateApplication,
  updateStatus,
} from "../api/application";
import { eventQueryKey } from "../api/extraction";
import { analyticsQueryKey } from "../api/analytics";
import { getErrorMessage } from "../api/client";
import {
  APPLICATION_STATUSES,
  STATUS_LABELS,
  type ApplicationStatus,
  type CreateApplicationInput,
} from "../types/application";
import { ApplicationForm } from "./ApplicationForm";
import { eventLabel, formatEventDate } from "../utils/event";
import { Modal } from "./Modal";

const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeZone: "UTC",
});
const timeFormatter = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
});

export function ApplicationDetails({
  id,
  userId,
  onClose,
}: {
  id: string;
  userId: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const queryKey = applicationQueryKey(userId);
  const query = useQuery({
    queryKey: [...queryKey, id],
    queryFn: () => getApplicationById(id),
    retry: false,
  });
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey }),
      queryClient.invalidateQueries({ queryKey: analyticsQueryKey(userId) }),
    ]);
  const editMutation = useMutation({
    mutationFn: (input: CreateApplicationInput) => {
      const { status: _status, ...details } = input;
      return updateApplication(id, details);
    },
    onSuccess: async () => {
      await refresh();
      setEditing(false);
    },
  });
  const statusMutation = useMutation({
    mutationFn: (status: ApplicationStatus) => updateStatus(id, status),
    onSettled: refresh,
  });
  const repeatMutation = useMutation({
    mutationFn: (status: ApplicationStatus) => updateStatus(id, status, true),
    onSettled: refresh,
  });
  const deleteMutation = useMutation({
    mutationFn: () => deleteApplication(id),
    onSuccess: () => {
      onClose();
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: eventQueryKey(userId) });
      void queryClient.invalidateQueries({
        queryKey: analyticsQueryKey(userId),
      });
    },
  });
  const busy =
    repeatMutation.isPending ||
    editMutation.isPending ||
    statusMutation.isPending ||
    deleteMutation.isPending;
  const application = query.data;
  const error =
    repeatMutation.error || statusMutation.error || deleteMutation.error;
  const safeJobUrl =
    application?.jobUrl && /^https?:\/\//i.test(application.jobUrl)
      ? application.jobUrl
      : null;

  return (
    <Modal
      title={editing ? "Edit application" : "Application details"}
      onClose={onClose}
      busy={busy}
    >
      {query.isPending ? (
        <p className="text-sm text-slate-500">Loading application…</p>
      ) : query.isError ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-red-700">
            {getErrorMessage(query.error)}
          </p>
          <button
            className="text-sm font-medium text-blue-700"
            onClick={() => void query.refetch()}
          >
            Try again
          </button>
        </div>
      ) : application && editing ? (
        <ApplicationForm
          application={application}
          busy={busy}
          onSave={(input) => editMutation.mutateAsync(input)}
          onCancel={() => setEditing(false)}
        />
      ) : (
        application && (
          <div className="space-y-6">
            <div>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="break-words text-2xl font-semibold tracking-tight">
                    {application.company}
                  </h3>
                  <p className="mt-1 break-words text-slate-600">
                    {application.role}
                  </p>
                </div>
                <button
                  disabled={busy || confirmDelete}
                  onClick={() => setEditing(true)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50"
                >
                  Edit
                </button>
              </div>
              <dl className="mt-5 grid grid-cols-2 gap-4 text-sm">
                <div>
                  <dt className="text-slate-500">Location</dt>
                  <dd className="mt-1 break-words font-medium">
                    {application.location || "Not specified"}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Tracked on</dt>
                  <dd className="mt-1 font-medium">
                    {dateFormatter.format(new Date(application.appliedAt))}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Source</dt>
                  <dd className="mt-1 font-medium">
                    {application.source === "MANUAL" ? "Manual" : "Gmail"}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Job posting</dt>
                  <dd className="mt-1">
                    {safeJobUrl ? (
                      <a
                        className="font-medium text-blue-700 underline"
                        href={safeJobUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Open posting
                      </a>
                    ) : (
                      "Not linked"
                    )}
                  </dd>
                </div>
              </dl>
            </div>
            <label className="block text-sm font-medium">
              Status
              <select
                value={application.status}
                disabled={busy || confirmDelete}
                onChange={(event) =>
                  statusMutation.mutate(event.target.value as ApplicationStatus)
                }
                className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 disabled:opacity-60"
              >
                {APPLICATION_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {STATUS_LABELS[status]}
                  </option>
                ))}
              </select>
            </label>
            <button
              disabled={busy || confirmDelete}
              className="rounded-lg border border-blue-200 px-3 py-2 text-sm font-semibold text-blue-700"
              onClick={() => repeatMutation.mutate(application.status)}
            >
              Record another round ({STATUS_LABELS[application.status]})
            </button>
            <section className="space-y-2 border-t border-slate-200 pt-5">
              <h3 className="font-semibold">
                Company emails ({application.emails?.length ?? 0})
              </h3>
              {!application.emails?.length && (
                <p className="text-sm text-slate-500">
                  No linked mail yet. Process or link messages in Gmail.
                </p>
              )}
              {application.emails?.map((mail) => (
                <details
                  key={mail.id}
                  className="rounded-xl border border-slate-200 p-3 text-sm"
                >
                  <summary className="cursor-pointer break-words font-medium text-blue-800">
                    {mail.subject}
                    <span className="mt-1 block break-all text-xs font-normal text-slate-500">
                      {mail.sender} ·{" "}
                      {timeFormatter.format(new Date(mail.receivedAt))}
                    </span>
                  </summary>
                  <div className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-words bg-slate-50 p-3">
                    {mail.body || mail.snippet}
                  </div>
                </details>
              ))}
            </section>
            {application.notes && (
              <section>
                <h3 className="text-sm font-semibold">Notes</h3>
                <p className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 text-sm leading-6 text-slate-700">
                  {application.notes}
                </p>
              </section>
            )}
            <section className="border-t border-slate-200 pt-5">
              <h3 className="font-semibold">Recruitment events</h3>
              {(application.events || []).length === 0 ? (
                <p className="mt-2 text-sm text-slate-500">
                  No extracted dates.
                </p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {application.events.map((event) => (
                    <li
                      key={event.id}
                      className="rounded-lg bg-slate-50 p-3 text-sm"
                    >
                      <span className="font-medium">
                        {eventLabel(event.type)}
                      </span>
                      <p className="text-slate-600">{formatEventDate(event)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="border-t border-slate-200 pt-5">
              <h3 className="font-semibold">Status history</h3>
              {application.history.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">
                  No status history recorded yet.
                </p>
              ) : (
                <ol className="mt-4 space-y-4 border-l-2 border-slate-200 pl-4">
                  {application.history.map((item) => (
                    <li key={item.id} className="relative text-sm">
                      <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-blue-700" />
                      <p className="font-medium">
                        {item.label && (
                          <span className="block text-xs text-blue-700">
                            {item.label}
                          </span>
                        )}
                        {item.previousStatus
                          ? `${STATUS_LABELS[item.previousStatus]} → ${STATUS_LABELS[item.newStatus]}`
                          : `Created as ${STATUS_LABELS[item.newStatus]}`}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {timeFormatter.format(new Date(item.changedAt))}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </section>
            {error && (
              <p
                role="alert"
                className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
              >
                {getErrorMessage(error)}
              </p>
            )}
            <div className="border-t border-slate-200 pt-4">
              {confirmDelete ? (
                <div className="rounded-lg border border-red-200 bg-red-50 p-4">
                  <p className="text-sm text-red-900">
                    Delete this application, its status history and events? This
                    cannot be undone.
                  </p>
                  <div className="mt-3 flex justify-end gap-2">
                    <button
                      disabled={busy}
                      onClick={() => setConfirmDelete(false)}
                      className="rounded-lg border border-red-200 bg-white px-3 py-2 text-sm"
                    >
                      Cancel
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => deleteMutation.mutate()}
                      className="rounded-lg bg-red-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {deleteMutation.isPending
                        ? "Deleting…"
                        : "Delete application"}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  disabled={busy}
                  onClick={() => {
                    deleteMutation.reset();
                    setConfirmDelete(true);
                  }}
                  className="text-sm font-medium text-red-700 hover:underline disabled:opacity-50"
                >
                  Delete application
                </button>
              )}
            </div>
          </div>
        )
      )}
    </Modal>
  );
}
