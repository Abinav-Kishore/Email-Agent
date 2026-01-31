const axios = require("axios");

const HF_LEGACY_URL_BASE = "https://router.huggingface.co/models";
const HF_CHAT_COMPLETIONS_URL =
  "https://router.huggingface.co/v1/chat/completions";

function getConfig() {
  const apiKey = process.env.HUGGINGFACE_API_KEY || process.env.HF_TOKEN;
  const model = process.env.HF_MODEL || "allura-forge/Llama-3.3-8B-Instruct";
  if (!apiKey) {
    throw new Error(
      "Missing Hugging Face token. Set HUGGINGFACE_API_KEY (or HF_TOKEN) in environment."
    );
  }
  return { apiKey, model };
}

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatAxiosError(error) {
  const status = error?.response?.status;
  const data = error?.response?.data;
  const msg = error?.message || String(error);
  const detail = data
    ? typeof data === "string"
      ? data
      : JSON.stringify(data)
    : "";
  return { status, msg, detail };
}

async function generateText(prompt, options = {}) {
  const { apiKey, model } = getConfig();

  const max_new_tokens = options.max_new_tokens ?? 300;
  const temperature = options.temperature ?? 0.4;
  const mode = String(
    options.mode || process.env.HF_API_MODE || "chat"
  ).toLowerCase();

  if (mode === "chat") {
    try {
      const res = await axios.post(
        HF_CHAT_COMPLETIONS_URL,
        {
          model,
          messages: [{ role: "user", content: prompt }],
          max_tokens: max_new_tokens,
          temperature,
        },
        {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          timeout: 120000,
        }
      );

      const content =
        res?.data?.choices?.[0]?.message?.content ??
        res?.data?.choices?.[0]?.text ??
        "";

      if (content) return String(content);
      return JSON.stringify(res.data);
    } catch (e) {
      const { status, detail } = formatAxiosError(e);

      if (status === 410) {
        throw new Error(
          `Hugging Face returned 410 (Gone) for model ${model}. This usually means the model is not available on the free/serverless Inference API. ` +
            `Try a different HF model that supports inference, or run the model locally. Details: ${detail}`
        );
      }

      if (status === 401 || status === 403) {
        throw new Error(
          `Hugging Face auth failed (${status}). Verify HUGGINGFACE_API_KEY is a valid HF access token with inference permissions. Details: ${detail}`
        );
      }

      // Fall back to legacy endpoint if chat completions isn't supported.
    }
  }

  // Legacy endpoint: /models/{repo}
  const url = `${HF_LEGACY_URL_BASE}/${model}`;
  const payload = {
    inputs: prompt,
    parameters: {
      max_new_tokens,
      temperature,
      return_full_text: false,
    },
    options: {
      wait_for_model: true,
    },
  };

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await axios.post(url, payload, {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        timeout: 120000,
      });

      if (
        Array.isArray(res.data) &&
        res.data[0] &&
        res.data[0].generated_text
      ) {
        return String(res.data[0].generated_text);
      }

      if (res.data && res.data.generated_text) {
        return String(res.data.generated_text);
      }

      if (res.data && res.data.error) {
        const msg = String(res.data.error);
        const waitSeconds = Number(res.data.estimated_time || 0);
        if (
          msg.toLowerCase().includes("loading") &&
          waitSeconds > 0 &&
          attempt < 2
        ) {
          await sleep(Math.ceil(waitSeconds * 1000));
          continue;
        }
        throw new Error(`Hugging Face Inference error: ${msg}`);
      }

      return typeof res.data === "string" ? res.data : JSON.stringify(res.data);
    } catch (e) {
      const { status, detail, msg } = formatAxiosError(e);
      if (status === 410) {
        throw new Error(
          `Hugging Face returned 410 (Gone) for model ${model}. This model likely isn't available on free/serverless inference. Details: ${
            detail || msg
          }`
        );
      }
      if (attempt >= 2) {
        throw new Error(`Hugging Face request failed: ${detail || msg}`);
      }
    }
  }

  throw new Error("Hugging Face Inference error: exhausted retries");
}

module.exports = { generateText };
