import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { ContactShadows } from '../../src/render/contact-shadows';

describe('마당 발밑 그늘', () => {
  it('떠다니는 원점 안에서 보이는 대상만 따라가며 점프와 줌아웃에 맞춰 사라진다', () => {
    const contacts = new ContactShadows(), origin = new T.Group();
    const hero = new T.Group(), tree = new T.Group();
    origin.position.set(10, 0, 48);
    origin.add(hero, tree);
    hero.position.set(2, 0, -12);
    tree.visible = false;
    contacts.add(hero, .69, .5);
    contacts.add(tree, 1.2);
    contacts.update(origin, 2);
    const mesh = origin.getObjectByName('yard-contact-shadows') as T.InstancedMesh;
    expect(mesh.count).toBe(1);
    const m = new T.Matrix4();
    mesh.getMatrixAt(0, m);
    expect(m.elements[12]).toBe(2);
    expect(m.elements[14]).toBe(-12);
    hero.position.y = .5;
    contacts.update(origin, 2);
    mesh.getMatrixAt(0, m);
    expect(m.elements[5]).toBeCloseTo(.5);
    hero.position.y = 1.2;
    contacts.update(origin, 2);
    expect(mesh.visible).toBe(false);
    hero.position.y = 0;
    tree.visible = true;
    contacts.update(origin, 2);
    expect(mesh.count).toBe(2);
    contacts.update(origin, 150);
    expect(mesh.visible).toBe(false);
    hero.removeFromParent();
    contacts.update(origin, 2);
    expect(mesh.count).toBe(1);
  });
});
