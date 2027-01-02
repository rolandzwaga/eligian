/** The operations that completion offers */
import { describe, expect, it } from 'vitest';
import { OPERATION_REGISTRY } from '../compiler/operations/index.js';
import { getAllOperations } from '../completion/registry.js';

const operation = (name: string) => getAllOperations().find(op => op.systemName === name);

describe('Operation Registry', () => {
  it('is sorted by name', () => {
    const names = getAllOperations().map(op => op.systemName);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });

  it.each(['breakForEach', 'continueForEach', 'forEach'])(
    'leaves out %s, which a keyword writes',
    name => {
      expect(OPERATION_REGISTRY[name]).toBeDefined();
      expect(operation(name)).toBeUndefined();
    }
  );

  it('has everything else the compiler knows: 85 of Eligius and addController', () => {
    expect(getAllOperations()).toHaveLength(86);
    expect(operation('addController')).toBeDefined();
  });

  it('has the parameters, dependencies and outputs of an operation', () => {
    const selectElement = operation('selectElement');
    expect(selectElement?.description).toContain('select');
    expect(selectElement?.parameters.find(p => p.name === 'selector')?.required).toBe(true);
    expect(selectElement?.outputs.map(o => o.name)).toContain('selectedElement');
    expect(operation('addClass')?.dependencies.map(d => d.name)).toContain('selectedElement');
  });
});
