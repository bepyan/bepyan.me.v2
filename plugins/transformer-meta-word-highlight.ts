import {
  findAllSubstringIndexes,
  parseMetaHighlightWords,
} from '@shikijs/transformers';
import type { ShikiTransformer } from 'shiki';

const quotedAttributePattern = /[\w-]+="[^"]*"/g;

export function transformerMetaWordHighlight(): ShikiTransformer {
  return {
    name: 'transformer-meta-word-highlight',
    preprocess(code, options) {
      const metaString = this.options.meta?.__raw;
      if (!metaString) return;

      const words = parseMetaHighlightWords(
        metaString.replace(quotedAttributePattern, ''),
      );
      options.decorations ||= [];
      for (const word of words) {
        for (const index of findAllSubstringIndexes(code, word)) {
          options.decorations.push({
            start: index,
            end: index + word.length,
            properties: { class: 'highlighted-word' },
          });
        }
      }
    },
  };
}
