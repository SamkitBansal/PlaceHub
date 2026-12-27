import {useQuery} from "@tanstack/react-query";
import {CalendarDays} from "lucide-react";
import {eventQueryKey,getEvents} from "../api/extraction";
import {getErrorMessage} from "../api/client";
import {formatEventDate,eventLabel} from "../utils/event";

export function EventList({userId}:{userId:string}){
    const query=useQuery({queryKey:eventQueryKey(userId),queryFn:getEvents,retry:false});
    return <section className="mt-6 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900"><CalendarDays size={18} className="text-blue-700"/>Upcoming recruitment events</h2>
        {query.isPending?<p className="mt-3 text-sm text-slate-500">Loading events…</p>:query.isError?<p role="alert" className="mt-3 text-sm text-red-700">{getErrorMessage(query.error)}</p>:query.data.length===0?<p className="mt-3 text-sm text-slate-500">No upcoming dates extracted yet.</p>:
            <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{query.data.map(event=><li key={event.id} className="rounded-lg border border-slate-200 p-3"><p className="text-xs font-semibold text-blue-700">{eventLabel(event.type)} · {formatEventDate(event)}</p><p className="mt-1 break-words text-sm font-semibold text-slate-900">{event.application.company}</p><p className="break-words text-xs text-slate-600">{event.application.role}</p></li>)}</ul>}
        <p className="mt-3 text-xs text-slate-500">AI-extracted dates — verify with your original email before relying on them.</p>
    </section>;
}
