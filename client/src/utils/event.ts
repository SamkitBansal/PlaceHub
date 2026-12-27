import type {ApplicationEvent} from "../types/application";
export function formatEventDate(event:ApplicationEvent){
    return new Intl.DateTimeFormat("en-IN",event.dateOnly?{dateStyle:"medium",timeZone:"UTC"}:{dateStyle:"medium",timeStyle:"short"}).format(new Date(event.startsAt))+(event.dateOnly?" (date only)":"");
}
export function eventLabel(type:ApplicationEvent["type"]){return type==="ASSESSMENT"?"Assessment":type==="INTERVIEW"?"Interview":"Deadline";}
