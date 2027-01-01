/**
 * Data Model Migration Tests (Feature 045, Phase 4B)
 *
 * Tests for the migration from LabelGroup/Translation to ILocalesConfiguration format.
 * Tests cover:
 * - buildKeyTree() - converts ILocalesConfiguration to KeyTreeNode[]
 *
 * These tests follow TDD approach - written before implementation.
 */

import type { ILocalesConfiguration } from 'eligius';
import { describe, expect, it } from 'vitest';
import { buildKeyTree } from '../key-tree-builder.js';

describe('Data Model Migration (Feature 045, Phase 4B)', () => {
  describe('buildKeyTree() - ILocalesConfiguration to KeyTreeNode[]', () => {
    it('should convert simple flat locale data to tree', () => {
      const locales: ILocalesConfiguration = {
        'en-US': {
          home: 'Home',
          about: 'About',
        },
        'nl-NL': {
          home: 'Thuis',
          about: 'Over Ons',
        },
      };

      const tree = buildKeyTree(locales);

      expect(tree).toHaveLength(2);

      const homeNode = tree.find(n => n.name === 'home');
      expect(homeNode).toBeDefined();
      expect(homeNode?.isLeaf).toBe(true);
      expect(homeNode?.fullKey).toBe('home');
      expect(homeNode?.translations?.['en-US']).toBe('Home');
      expect(homeNode?.translations?.['nl-NL']).toBe('Thuis');

      const aboutNode = tree.find(n => n.name === 'about');
      expect(aboutNode).toBeDefined();
      expect(aboutNode?.translations?.['en-US']).toBe('About');
      expect(aboutNode?.translations?.['nl-NL']).toBe('Over Ons');
    });

    it('should convert nested locale data to tree', () => {
      const locales: ILocalesConfiguration = {
        'en-US': {
          nav: {
            home: 'Home',
            about: 'About Us',
          },
        },
        'nl-NL': {
          nav: {
            home: 'Thuis',
            about: 'Over Ons',
          },
        },
      };

      const tree = buildKeyTree(locales);

      expect(tree).toHaveLength(1);

      const navNode = tree[0];
      expect(navNode.name).toBe('nav');
      expect(navNode.fullKey).toBe('nav');
      expect(navNode.isLeaf).toBe(false);
      expect(navNode.children).toHaveLength(2);

      const homeNode = navNode.children.find(n => n.name === 'home');
      expect(homeNode).toBeDefined();
      expect(homeNode?.fullKey).toBe('nav.home');
      expect(homeNode?.isLeaf).toBe(true);
      expect(homeNode?.translations?.['en-US']).toBe('Home');
      expect(homeNode?.translations?.['nl-NL']).toBe('Thuis');
    });

    it('should handle deeply nested keys', () => {
      const locales: ILocalesConfiguration = {
        'en-US': {
          app: {
            ui: {
              buttons: {
                submit: 'Submit',
                cancel: 'Cancel',
              },
            },
          },
        },
      };

      const tree = buildKeyTree(locales);

      expect(tree).toHaveLength(1);
      expect(tree[0].name).toBe('app');
      expect(tree[0].fullKey).toBe('app');
      expect(tree[0].isLeaf).toBe(false);

      const uiNode = tree[0].children[0];
      expect(uiNode.name).toBe('ui');
      expect(uiNode.fullKey).toBe('app.ui');

      const buttonsNode = uiNode.children[0];
      expect(buttonsNode.name).toBe('buttons');
      expect(buttonsNode.fullKey).toBe('app.ui.buttons');

      const submitNode = buttonsNode.children.find(n => n.name === 'submit');
      expect(submitNode?.fullKey).toBe('app.ui.buttons.submit');
      expect(submitNode?.isLeaf).toBe(true);
      expect(submitNode?.translations?.['en-US']).toBe('Submit');
    });

    it('should handle missing translations in some locales', () => {
      const locales: ILocalesConfiguration = {
        'en-US': {
          nav: {
            home: 'Home',
            about: 'About',
          },
        },
        'nl-NL': {
          nav: {
            home: 'Thuis',
            // 'about' is missing in nl-NL
          },
        },
      };

      const tree = buildKeyTree(locales);

      const navNode = tree[0];
      const aboutNode = navNode.children.find(n => n.name === 'about');

      expect(aboutNode?.translations?.['en-US']).toBe('About');
      expect(aboutNode?.translations).not.toHaveProperty('nl-NL');
    });

    it('should handle empty locale configuration', () => {
      const locales: ILocalesConfiguration = {};

      const tree = buildKeyTree(locales);

      expect(tree).toHaveLength(0);
    });

    it('should handle locale with empty data', () => {
      const locales: ILocalesConfiguration = {
        'en-US': {},
      };

      const tree = buildKeyTree(locales);

      expect(tree).toHaveLength(0);
    });

    it('should extract all locale codes', () => {
      const locales: ILocalesConfiguration = {
        'en-US': { home: 'Home' },
        'nl-NL': { home: 'Thuis' },
        'fr-FR': { home: 'Accueil' },
      };

      const tree = buildKeyTree(locales);

      const homeNode = tree[0];
      expect(Object.keys(homeNode.translations ?? {})).toHaveLength(3);
      expect(homeNode.translations?.['en-US']).toBe('Home');
      expect(homeNode.translations?.['nl-NL']).toBe('Thuis');
      expect(homeNode.translations?.['fr-FR']).toBe('Accueil');
    });

    it('should sort keys alphabetically at each level', () => {
      const locales: ILocalesConfiguration = {
        'en-US': {
          zebra: 'Zebra',
          apple: 'Apple',
          mango: 'Mango',
        },
      };

      const tree = buildKeyTree(locales);

      expect(tree[0].name).toBe('apple');
      expect(tree[1].name).toBe('mango');
      expect(tree[2].name).toBe('zebra');
    });
  });
});
