import {api} from "./client";
import type {AIStatus,ProcessingResult} from "../types/email";
import type {UpcomingEvent} from "../types/application";

export const eventQueryKey = (userId:string)=>["events",userId] as const;
export async function getAIStatus(){return (await api.get<AIStatus>("/extraction/status")).data;}
export async function processEmail(id:string){return (await api.post<ProcessingResult>(`/extraction/emails/${id}/process`)).data;}
export async function processEmails(){return (await api.post<{results:ProcessingResult[];remaining:number}>("/extraction/process")).data;}
export async function getEvents(){return (await api.get<UpcomingEvent[]>("/extraction/events")).data;}
