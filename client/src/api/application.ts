import { api } from "./client";
import type {
    Application, ApplicationDetails, ApplicationStatus,
    CreateApplicationInput, UpdateApplicationInput,
} from "../types/application";

export async function getApplications(): Promise<Application[]> {
    const { data } = await api.get<Application[]>("/applications");
    return data;
}

export async function getApplicationById(id: string): Promise<ApplicationDetails> {
    const { data } = await api.get<ApplicationDetails>(`/applications/${id}`);
    return data;
}

export async function createApplication(input: CreateApplicationInput): Promise<Application> {
    const { data } = await api.post<Application>("/applications", input);
    return data;
}

export async function updateApplication(id: string, input: UpdateApplicationInput): Promise<ApplicationDetails> {
    const { data } = await api.patch<ApplicationDetails>(`/applications/${id}`, input);
    return data;
}

export async function updateStatus(id: string, status: ApplicationStatus, repeat=false): Promise<Application> {
    const { data } = await api.patch<Application>(`/applications/${id}/status`, { status, repeat });
    return data;
}

export async function deleteApplication(id: string): Promise<void> {
    await api.delete(`/applications/${id}`);
}

export const applicationQueryKey = (userId: string) => ["applications", userId] as const;
