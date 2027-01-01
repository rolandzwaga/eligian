/**
 * Tests for name-resolver.ts - Name resolution for unified action/operation calls
 */

import { describe, expect, it } from 'vitest';
import type {
  EndableActionDefinition,
  Program,
  RegularActionDefinition,
} from '../../generated/ast.js';
import { findActionByName } from '../name-resolver.js';

// Minimal action nodes: only the fields the resolver reads. `$container` is omitted because the
// nodes are created before the Program that owns them.
const regularAction = (name: string): RegularActionDefinition =>
  ({
    $type: 'RegularActionDefinition',
    name,
    parameters: [],
    operations: [],
  }) as unknown as RegularActionDefinition;

const endableAction = (name: string): EndableActionDefinition =>
  ({
    $type: 'EndableActionDefinition',
    name,
    parameters: [],
    startOperations: [],
    endOperations: [],
  }) as unknown as EndableActionDefinition;

describe('name-resolver', () => {
  describe('findActionByName', () => {
    it('should find regular action by name', () => {
      const program: Program = {
        $type: 'Program',
        statements: [regularAction('fadeIn')],
      };

      const action = findActionByName('fadeIn', program);
      expect(action).toBeDefined();
      expect(action?.name).toBe('fadeIn');
    });

    it('should find endable action by name', () => {
      const program: Program = {
        $type: 'Program',
        statements: [endableAction('slideIn')],
      };

      const action = findActionByName('slideIn', program);
      expect(action).toBeDefined();
      expect(action?.name).toBe('slideIn');
    });

    it('should return undefined for non-existent action', () => {
      const program: Program = {
        $type: 'Program',
        statements: [],
      };

      const action = findActionByName('nonExistent', program);
      expect(action).toBeUndefined();
    });
  });
});
