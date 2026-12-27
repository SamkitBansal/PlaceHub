import { AppError } from "../middleware/error.middleware";

export function getAIConfig() {
    const enabled = process.env.AI_ENABLED === "true";
    const model = process.env.OLLAMA_MODEL || "qwen2.5:7b";
    // Explicit allowlist of downloadable local models; no cloud-model or URL override.
    if (enabled && !["qwen2.5:7b", "qwen2.5:3b"].includes(model)) {
        throw new AppError(503, "Choose a supported local Ollama model: qwen2.5:7b or qwen2.5:3b.");
    }
    return { enabled, model, url: "http://127.0.0.1:11434/api/chat" };
}
