import { file } from 'bun';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import chalk from 'chalk';
import { readFile } from 'fs/promises';
import { storesURLOnly } from './src/urlItem.js';
import { RecipeEngine } from './src/recipe.js';
import { Log } from './src/logger.js';
import { validateRecipeFields } from './src/fieldValidator.js';

class ArgumentParser {
  async parse() {
    const args = Bun.argv.slice(2);
    const parsedArgs = {};
    let isDebug = false;

    for (let i = 0; i < args.length; i++) {
      if (args[i] === '--debug') {
        isDebug = true;
      } else if (args[i].startsWith('--')) {
        parsedArgs[args[i].replace('--', '')] = args[i + 1];
        i++;
      }
    }

    return { parsedArgs, isDebug };
  }

  validate(parsedArgs) {
    if (!parsedArgs.recipe || !parsedArgs.type) {
      Log.error('Usage: bun run engine.js --recipe <recipe_path> --type <step_type> [--input <input>]');
      process.exit(1);
    }
  }
}

class JsonColorizer {
  colorize(obj) {
    const json = JSON.stringify(obj, null, 2);
    return json.replace(/"(\w+)":/g, (match, p1) => `"${chalk.cyan(p1)}":`)
               .replace(/"([^"]+)"(?=,|\n|\s*})/g, (match, p1) => `"${chalk.green(p1)}"`)
               .replace(/: (\d+)(,?)/g, (match, p1, p2) => `: ${chalk.yellow(p1)}${p2}`)
               .replace(/: (true|false)(,?)/g, (match, p1, p2) => `: ${chalk.magenta(p1)}${p2}`)
               .replace(/: (null)(,?)/g, (match, p1, p2) => `: ${chalk.gray(p1)}${p2}`);
  }
}

export class Engine {
  constructor() {
    this.argumentParser = new ArgumentParser();
    this.jsonColorizer = new JsonColorizer();
    this.loadEnvVariables();
  }

  async loadEnvVariables() {
    const __dirname = dirname(fileURLToPath(import.meta.url));
    const envPath = resolve(__dirname, '.env');

    try {
      const env = await file(envPath).text();
      const envVariables = Object.fromEntries(
        env.split('\n')
          .filter(line => line.trim() !== '' && !line.startsWith('#'))
          .map(line => line.split('=').map(part => part.trim()))
      );

      Object.assign(process.env, envVariables);
      Log.debug("loadEnvVariables: Environment variables loaded successfully", envVariables);
    } catch (error) {
      Log.error(`loadEnvVariables: Error loading .env file from ${envPath}:`, error.message);
    }
  }

  async loadRecipe(recipePath) {
    const recipeContent = await readFile(recipePath, 'utf-8');
    return JSON.parse(recipeContent);
  }

  getAdditionalOptions(parsedArgs) {
    return {
      debug: parsedArgs.debug === 'true',
      timeout: parseInt(process.env.DEFAULT_PAGE_LOAD_TIMEOUT) || 30000,
      userAgent: process.env.DEFAULT_USER_AGENT
    };
  }

  getEngineCommandType(commandType) {
    const commandTypeMap = {
      'autocomplete': 'autocomplete_steps',
      'url': 'url_steps'
    };
    return commandTypeMap[commandType] || commandType;
  }

  getVisibleAutocompleteFields(recipe) {
    const visibleFields = new Set();

    if (!recipe.autocomplete_steps || !Array.isArray(recipe.autocomplete_steps)) {
      return visibleFields;
    }

    for (const step of recipe.autocomplete_steps) {
      if (!step.output?.name || !step.output.show) continue;
      visibleFields.add(step.output.name.replace(/\$[a-zA-Z]+/g, ''));
    }

    return visibleFields;
  }

  restructureOutputByIndex(result, ignoredFields = new Set(), visibleFields = null) {
    const debug = {};
    const results = [];
    const indexedVariables = {};

    for (const [key, value] of Object.entries(result)) {
      const match = key.match(/^([A-Z_]+)(\d+)$/);
      if (match) {
        const [, prefix, index] = match;
        if (ignoredFields.has(prefix)) continue;
        if (visibleFields && visibleFields.size > 0 && !visibleFields.has(prefix)) continue;
        if (!indexedVariables[index]) {
          indexedVariables[index] = {};
        }
        indexedVariables[index][prefix] = value;
      } else {
        debug[key] = value;
      }
    }

    results.push(...Object.values(indexedVariables));

    // Only include debug if in debug mode
    return Log.isDebug ? { debug, results } : { results };
  }

  restructureOutputByStepConfig(result, recipe, ignoredFields = new Set()) {
    const debug = { ...result };
    const filteredResult = {};

    if (recipe.url_steps && Array.isArray(recipe.url_steps)) {
      for (const step of recipe.url_steps) {
        if (step.output && step.output.name && step.output.show) {
          const outputName = step.output.name;
          const fieldName = outputName.replace(/\$[a-zA-Z]+/g, '');
          if (ignoredFields.has(fieldName)) continue;
          if (result.hasOwnProperty(outputName)) {
            filteredResult[outputName] = result[outputName];
          } else if (outputName.includes('$')) {
            const pattern = new RegExp('^' + outputName.replace(/\$[a-zA-Z]+/g, '\\d+') + '$');
            for (const key of Object.keys(result)) {
              if (pattern.test(key)) {
                filteredResult[key] = result[key];
              }
            }
          }
        }
      }
    }

    return Log.isDebug
      ? { debug, results: filteredResult }
      : { results: filteredResult };
  }

  async executeRecipe(recipePath, commandType, input, engine = new RecipeEngine()) {
    const recipe = await this.loadRecipe(recipePath);
    Log.debug('Loaded recipe:', recipePath);

    const needsBrowser = !storesURLOnly(recipe);
    if (needsBrowser) await engine.initialize();

    try {
      const stepType = this.getEngineCommandType(commandType);
      const rawResult = await engine.executeRecipe(recipe, stepType, input);
      const ignoredFields = validateRecipeFields(recipe, stepType);
      let finalResult;

      if (commandType === 'autocomplete') {
        finalResult = this.restructureOutputByIndex(
          rawResult,
          ignoredFields,
          this.getVisibleAutocompleteFields(recipe)
        );
      } else if (commandType === 'url') {
        finalResult = this.restructureOutputByStepConfig(rawResult, recipe, ignoredFields);
      } else {
        Log.error('Unknown command type:', commandType);
      }

      return finalResult;
    } finally {
      if (needsBrowser) await engine.close();
    }
  }

  handleError(error) {
    if (error instanceof SyntaxError) {
      Log.error('Error parsing recipe JSON:', error);
    } else if (error instanceof TypeError) {
      Log.error('Error executing recipe steps:', error);
    } else {
      Log.error('Unexpected error:', error);
    }
  }

  async run() {
    const { parsedArgs, isDebug } = await this.argumentParser.parse();
    Log.isDebug = isDebug;

    this.argumentParser.validate(parsedArgs);

    const { recipe: recipePath, type: stepType, input = '' } = parsedArgs;

    try {
      const output = await this.executeRecipe(recipePath, stepType, input);
      console.log(this.jsonColorizer.colorize(output));
    } catch (error) {
      this.handleError(error);
    }
  }
}

if (import.meta.main) {
  await new Engine().run();
}
