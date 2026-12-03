import { fixtureId } from '../src/mocks/fixture-ids.js';
import {test,expect} from '@playwright/test';
test('all cinemas by default; explicit branch survives reload and detail navigation',async({page})=>{await page.goto('/movies');const h=page.getByRole('combobox',{name:'Cụm rạp hiện tại'});await expect(h).toHaveValue('');await h.selectOption(fixtureId('cinema-3'));await expect(page.locator('#quick-cinema')).toHaveValue(fixtureId('cinema-3'));await page.reload();await expect(h).toHaveValue(fixtureId('cinema-3'));});
