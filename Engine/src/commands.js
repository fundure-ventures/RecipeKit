import { publicPost } from './tiktok.js';
import { jsonText } from './jsonText.js';
import { Log } from './logger.js';
import _ from 'lodash';

function parseLoopBound(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.trunc(value);
  }

  const normalized = String(value ?? '').trim();
  if (normalized === '') {
    return NaN;
  }

  if (/^-?\d+$/.test(normalized)) {
    return parseInt(normalized, 10);
  }

  if (!/^[0-9+\-*/().\s]+$/.test(normalized)) {
    return parseInt(normalized, 10);
  }

  try {
    const evaluated = Function(`"use strict"; return (${normalized});`)();
    return Number.isFinite(evaluated) ? Math.trunc(evaluated) : NaN;
  } catch {
    return parseInt(normalized, 10);
  }
}

function parseJsonInput(value) {
  if (typeof value !== 'string') {
    return value;
  }

  const trimmed = value.trim();
  if (!(trimmed.startsWith('{') || trimmed.startsWith('['))) {
    return value;
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    return value;
  }
}

function resolveRequiredVariableInput(recipeEngine, stepInput, stepName) {
  if (typeof stepInput !== 'string' || !stepInput.startsWith('$')) {
    Log.error(`${stepName}: step.input must be a variable reference starting with "$"`);
    return { ok: false, value: undefined };
  }

  return {
    ok: true,
    value: recipeEngine.get(stepInput)
  };
}

export class StepExecutor {
    constructor(BrowserManager, RecipeEngine) {
      this.BrowserManager = BrowserManager;
      this.RecipeEngine = RecipeEngine;
      this.stepHandlers = {
        load: this.executeLoadStep,
        store_attribute: this.executeStoreAttributeStep,
        store_text: this.executeStoreTextStep,
        store_array: this.executeStoreArrayStep,
        regex: this.executeRegexStep,
        store: this.executeStoreStep,
        api_request: this.executeApiRequestStep,
        json_store_text: this.executeJsonStoreTextStep,
        json_count: this.executeJsonCountStep,
        url_encode: this.executeUrlEncodeStep,
        store_url: this.executeStoreUrlStep,
        replace: this.executeReplaceStep,
        store_count: this.executeStoreCountStep,
      };
    }
  
    async execute(step, stepNumber = null, totalSteps = null) {
      const handler = this.stepHandlers[step.command];
      const isLoop = (step?.config?.loop);
      const storeAsArray = (step?.command === 'store_array');

      let outputValue;
      let outputKey;

      if (!handler) {
        Log.error(`execute: Unknown step command: ${step.command}`);
        return;
      }
      
      // Log step configuration
      if (step.input) {
        const inputValue = this.RecipeEngine.replaceVariablesinString(step.input);
        Log.debug(`Input: ${step.input} → "${inputValue}"`);
      }
      if (step.url) {
        const urlValue = this.RecipeEngine.replaceVariablesinString(step.url);
        Log.debug(`URL: ${step.url} → "${urlValue}"`);
      }
      if (step.locator) {
        const locatorValue = this.RecipeEngine.replaceVariablesinString(step.locator);
        Log.debug(`Locator: ${step.locator} → "${locatorValue}"`);
      }
      if (step.expression) {
        Log.debug(`Expression: ${step.expression}`);
      }
      if (step.config) {
        Log.debug(`Config: ${JSON.stringify(step.config, null, 2)}`);
      }
      
      if (!step.output?.name) {
        Log.debug('⚠️  Step has no output defined');
      } else {
        Log.debug(`Output variable: ${step.output.name}`);
      }

      if (isLoop) {
        const loopFrom = parseLoopBound(this.RecipeEngine.replaceVariablesinString(String(step.config.loop.from)));
        const loopTo = parseLoopBound(this.RecipeEngine.replaceVariablesinString(String(step.config.loop.to)));
        const loopStep = parseLoopBound(this.RecipeEngine.replaceVariablesinString(String(step.config.loop.step)));
        Log.debug(`Loop: from ${loopFrom} to ${loopTo} (step: ${loopStep})`);
        for (let i = loopFrom; i <= loopTo; i += loopStep) {
          // Store loop index
          this.RecipeEngine.set(step.config.loop.index, i);
          outputKey = this.RecipeEngine.replaceVariablesinString(step?.output?.name);
          Log.debug(`  Loop iteration ${i}: output key = ${outputKey}`);

          if (storeAsArray) {
            outputValue = await handler.call(this, step);
            if (outputValue !== '') {
              this.RecipeEngine.push(outputKey, outputValue);
              Log.debug(`  → Stored in array: ${outputKey} = "${outputValue}"`);
            }
          } else {
            outputValue = await handler.call(this, step);
            this.RecipeEngine.set(outputKey, outputValue, step.config?.parameters?.format);
            Log.debug(`  → Stored: ${outputKey} = "${outputValue}"`);
          }
        }
      } else {
        outputKey = step?.output?.name;

        if (storeAsArray) {
          outputValue = await handler.call(this, step);
          if (outputValue !== '') {
            this.RecipeEngine.push(outputKey, outputValue);
            Log.debug(`→ Stored in array: ${outputKey} = "${outputValue}"`);
          }
        } else {
          outputValue = await handler.call(this, step);
          if (outputKey) {
            this.RecipeEngine.set(outputKey, outputValue, step.config?.parameters?.format);
            const displayValue = typeof outputValue === 'object' ? JSON.stringify(outputValue).substring(0, 200) : String(outputValue).substring(0, 200);
            Log.debug(`→ Stored: ${outputKey} = "${displayValue}"${outputValue && String(outputValue).length > 200 ? '...' : ''}`);
          } else {
            Log.debug(`→ Step executed (no output variable)`);
          }
        }
      }

      // Show current state of variables after step
      if (step.output?.name) {
        const finalValue = this.RecipeEngine.get(step.output.name);
        const displayFinal = typeof finalValue === 'object' ? JSON.stringify(finalValue).substring(0, 200) : String(finalValue).substring(0, 200);
        Log.debug(`✓ Paso completado. Variable ${step.output.name} = "${displayFinal}"${finalValue && String(finalValue).length > 200 ? '...' : ''}`);
      } else {
        Log.debug(`✓ Paso completado`);
      }
    }
  
    async executeLoadStep(step) {
      if (!step.url ) {
        Log.error('executeLoadStep: Missing required step properties');
        return '';
      }

      const url = this.RecipeEngine.replaceVariablesinString(step.url);
      let stepTimeout = (step.config?.timeout < process.env.MIN_PAGE_LOAD_TIMEOUT) ? process.env.MIN_PAGE_LOAD_TIMEOUT : step.config?.timeout;

      const options = {
        waitUntil: step.config?.js ? 'networkidle0' : 'domcontentloaded',
        timeout: stepTimeout || parseInt(process.env.DEFAULT_PAGE_LOAD_TIMEOUT),
      };

      if (step.config?.headers) {
        let replacedHeaders = JSON.stringify(step.config.headers);
        replacedHeaders = this.RecipeEngine.replaceVariablesinString(replacedHeaders);
        await this.BrowserManager.setExtraHTTPHeaders(JSON.parse(replacedHeaders));
      }
      
      if (step.config?.headers?.['Cookie']) {
        let cookie = this.RecipeEngine.replaceVariablesinString(step.config.headers["Cookie"]);
        let cookieParts = cookie.split("=");
        let domain = new URL(url).hostname;

        await this.BrowserManager.setCookies([
          { name: cookieParts[0], value: cookieParts[1], domain: domain }
        ]);
      }

      await this.BrowserManager.loadPage(url, options);
      Log.debug(`executeLoadStep: Page loaded: ${url} with options: ${JSON.stringify(options)} and headers: ${JSON.stringify(step.config?.headers)}`);
    }
  
    async executeStoreAttributeStep(step) {

      if (!step.locator && !step.attribute_name) {
        Log.error('executeStoreAttributeStep: Missing required step properties');
        return '';
      }

      const locator = this.RecipeEngine.replaceVariablesinString(step.locator);
      const element = await this.BrowserManager.querySelector(locator);
      
      if (!element) {
        Log.debug(`executeStoreAttributeStep: No elements found for locator: ${locator}`);
        return '';
      }

      const attributeValue = await element.evaluate((elem, attr) => elem.getAttribute(attr), step.attribute_name);

      return attributeValue;
    }
  
    async executeStoreTextStep(step) {

      if (!step.locator) {
        Log.error('executeStoreTextStep: Missing required step properties');
        return '';
      }

      const locator = this.RecipeEngine.replaceVariablesinString(step.locator);
      const element = await this.BrowserManager.querySelector(locator);

      if (!element) {
        Log.debug(`executeStoreTextStep: No elements found for locator: ${step.locator}`);
        return '';
      }

      if (step.output?.name === 'TIKTOK_POST' && step.output.show === false &&
          locator === "script#__UNIVERSAL_DATA_FOR_REHYDRATION__[type='application/json']") {
        return publicPost(await element.evaluate(el => el.textContent), this.RecipeEngine.get('RESOLVED'));
      }

      // Preserve word boundaries between adjacent paragraphs, as SwiftSoup's text() does.
      if (step.config?.parameters?.format === 'innerText') {
        return element.evaluate(el => (el.innerText ?? el.textContent).replace(/\s+/g, ' ').trim());
      }

      return element.evaluate(el => el.textContent.trim());
    }

    async executeStoreArrayStep(step) {
      if (!step.locator) {
        Log.error('executeStoreArrayStep: Missing required step properties');
        return '';
      }

      const locator = this.RecipeEngine.replaceVariablesinString(step.locator);
      const element = await this.BrowserManager.querySelector(locator);

      if (!element) {
        Log.debug(`executeStoreArrayStep: No element found for locator: ${step.locator}`);
        return '';
      }

      const textValue = await element.evaluate(el => el.textContent.trim());
      return textValue;
    }
  
    async executeRegexStep(step) {
      if (!step.input || !step.expression) {
        Log.error('executeRegexStep: Missing required step properties');
        return '';
      }

      let input = this.RecipeEngine.replaceVariablesinString(step.input);
      input = input.replace(/\\([\\/?!])/g, '$1');
      Log.debug(`Applying regex "${step.expression}" to input: "${input}"`);

      try {
        const regex = new RegExp(step.expression, 'gs');
        const matches = [...input.matchAll(regex)];

        if (matches.length === 0) {
          Log.debug(`⚠️  No regex match found for expression: ${step.expression} on input: "${input}"`);
          return input;
        }

        const [fullMatch, ...captureGroups] = matches[0];
        const output = captureGroups.find(group => group !== undefined) || fullMatch;
        Log.debug(`Regex match found: "${output.trim()}"`);
        
        return output.trim();
      } catch (error) {
        Log.error(`executeRegexStep: Error ${error.message}`);
        return input;
      }
    }
  
    async executeStoreStep(step) {
      if (!step.input) {
        Log.error('executeStoreStep: Missing required step properties');
        return '';
      }

      const output = this.RecipeEngine.replaceVariablesinString(step.input);
      return output;
    }
  
    async executeApiRequestStep(step) {
      if (!step.url || !step.config) {
        Log.error('executeApiRequestStep: Missing required step properties');
        return '';
      }

      let url = this.RecipeEngine.replaceVariablesinString(step.url);
      
      // Clone config and replace variables in body if present
      let config = { ...step.config };
      if (config.body) {
        config.body = this.RecipeEngine.replaceVariablesinString(config.body);
      }
      
      Log.debug(`Making API request: ${config.method || 'GET'} ${url}`);
      try {
        const response = await fetch(url, config);
        Log.debug(`Response status: ${response.status} ${response.statusText}`);
        if (!response.ok) {
          const errorText = await response.text().catch(() => 'Could not read error response');
          Log.error(`❌ API Request failed: ${response.status} ${response.statusText}`);
          Log.error(`   URL: ${url}`);
          Log.error(`   Error response: ${errorText.substring(0, 500)}`);
          throw new Error(`executeApiRequestStep HTTP error! status: ${response.status} ${response.statusText}`);
        }
        const output = await response.json();
        Log.debug(`✅ API response received (${JSON.stringify(output).length} chars)`);
        return output;
      } catch (error) {
        Log.error(`❌ executeApiRequestStep: Error fetching data: ${error.message}`);
        Log.error(`   URL attempted: ${url}`);
        return {};
      }
    }
  
    async executeJsonStoreTextStep(step) {
      if (!step.input || !step.locator) {
        Log.error('executeJsonStoreTextStep: Missing required step properties');
        return '';
      }

      const resolvedInput = resolveRequiredVariableInput(this.RecipeEngine, step.input, 'executeJsonStoreTextStep');
      if (!resolvedInput.ok) {
        return '';
      }

      const rawInput = resolvedInput.value;
      const input = parseJsonInput(rawInput);
      const locator = this.RecipeEngine.replaceVariablesinString(step.locator);
      Log.debug(`Extracting from JSON: locator "${locator}" from variable "${step.input}"`);
      const output = jsonText(input, locator, step.config?.parameters);
      Log.debug(`Extracted value: "${output}"`);
      return output
    }

    /**
     * Returns the number of elements in a JSON array at the given path.
     * Use this instead of json_store_text with a path ending in .length, so clients
     * (iOS, Android, etc.) can implement it without evaluating JavaScript.
     */
    async executeJsonCountStep(step) {
      if (!step.input || !step.locator) {
        Log.error('executeJsonCountStep: Missing required step properties (input, locator)');
        return '0';
      }

      const resolvedInput = resolveRequiredVariableInput(this.RecipeEngine, step.input, 'executeJsonCountStep');
      if (!resolvedInput.ok) {
        return '0';
      }

      const rawInput = resolvedInput.value;
      const input = parseJsonInput(rawInput);
      const locator = this.RecipeEngine.replaceVariablesinString(step.locator);
      Log.debug(`Counting array at JSON path "${locator}" from variable "${step.input}"`);
      const arr = _.get(input, locator);
      const count = Array.isArray(arr) ? arr.length : 0;
      Log.debug(`Array length: ${count}`);
      return String(count);
    }
  
    async executeUrlEncodeStep(step) {
      if (!step.input) {
        Log.error('executeUrlEncodeStep: Missing required step properties');
        return '';
      }
      const input = this.RecipeEngine.replaceVariablesinString(step.input);
      return encodeURIComponent(input);
    }
  
    async executeStoreUrlStep(step) {
      return this.BrowserManager.page.url();
    }

    async executeReplaceStep(step) {
      if (!step.input || !step.find || !step.replace) {
        Log.error('executeReplaceStep: Missing required step properties');
        return '';
      }
      const input = this.RecipeEngine.replaceVariablesinString(step.input);
      // Escape special regex characters in find string, then use global flag to replace all occurrences
      const escapedFind = step.find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escapedFind, 'g');
      const output = input.replace(regex, step.replace);
      return output;
    }

    async executeStoreCountStep(step) {
      if (!step.locator) {
        Log.error('executeStoreCountStep: Missing required step properties (locator)');
        return '';
      }
      const locator = this.RecipeEngine.replaceVariablesinString(step.locator);
      const count = await this.BrowserManager.countElements(locator);
      return String(count);
    }

}
