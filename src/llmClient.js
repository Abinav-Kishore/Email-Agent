const { generateText: generateHfText } = require("./huggingfaceClient");

async function generateText(prompt, options = {}) {
  return generateHfText(prompt, {
    max_new_tokens: options.max_new_tokens ?? options.max_tokens,
    temperature: options.temperature,
  });
}

module.exports = { generateText };
