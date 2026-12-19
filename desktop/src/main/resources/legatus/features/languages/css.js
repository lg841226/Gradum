const WORD = /[A-Za-z_-][A-Za-z0-9_-]*/y;
const NUMBER = /\d+(?:\.\d+)?/y;
const HEX = /#[0-9A-Fa-f]{3,8}\b/y;
const STRING = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/y;
const COMMENT = /\/\*[\s\S]*?\*\//y;

export const css = {
  indentUnit: 2,

  tokenize(text) {
    if (!text) {
      return [];
    }

    const tokens = [];
    const push = (value, cls) => {
      if (value) {
        tokens.push({text: value, cls});
      }
    };

    let depth = 0;
    let inValue = false;
    let index = 0;

    const scan = (pattern) => {
      pattern.lastIndex = index;
      const match = pattern.exec(text);
      return match && match.index === index ? match[0] : null;
    };

    const peekNonSpace = (from) => {
      for (let i = from; i < text.length; i++) {
        if (!/\s/.test(text[i])) {
          return text[i];
        }
      }
      return "";
    };

    while (index < text.length) {
      const char = text[index];

      if (char === "/" && text[index + 1] === "*") {
        const comment = scan(COMMENT) ?? "/*";
        push(comment, "com");
        index += comment.length;
        continue;
      }
      if (char === '"' || char === "'") {
        const value = scan(STRING) ?? char;
        push(value, "str");
        index += value.length;
        continue;
      }
      if (char === "@") {
        WORD.lastIndex = index + 1;
        const name = WORD.exec(text);
        if (name && name.index === index + 1) {
          push("@" + name[0], "property");
          index += name[0].length + 1;
          continue;
        }
      }
      if (char === "#") {
        const hex = scan(HEX);
        if (hex) {
          push(hex, "hex");
          index += hex.length;
          continue;
        }
        WORD.lastIndex = index + 1;
        const id = WORD.exec(text);
        if (id && id.index === index + 1) {
          push("#" + id[0], "property");
          index += id[0].length + 1;
          continue;
        }
      }
      if (char === ".") {
        WORD.lastIndex = index + 1;
        const cls = WORD.exec(text);
        if (cls && cls.index === index + 1) {
          push("." + cls[0], "property");
          index += cls[0].length + 1;
          continue;
        }
      }
      if (/\d/.test(char)) {
        const num = scan(NUMBER);
        if (num) {
          push(num, "num");
          index += num.length;
          continue;
        }
      }

      if (char === "{") {
        depth += 1;
        inValue = false;
      } else if (char === "}") {
        depth = Math.max(0, depth - 1);
        inValue = false;
      } else if (char === ";") {
        inValue = false;
      } else if (char === ":" && depth > 0 && !inValue) {
        inValue = true;
      }

      const word = scan(WORD);
      if (word) {
        const next = peekNonSpace(index + word.length);
        if (next === "(") {
          push(word, "cssfn");
        } else if (next === ":") {
          push(word, null);
        } else if (word.startsWith("--")) {
          push(word, "property");
        } else if (inValue) {
          push(word, "cssvalue");
        } else {
          push(word, "property");
        }
        index += word.length;
        continue;
      }

      push(char, null);
      index += 1;
    }
    return tokens;
  },

  completion: null,
};
