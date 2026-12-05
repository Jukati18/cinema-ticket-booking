import { test, expect } from '@playwright/test';
import { fixtureId } from '../src/mocks/fixture-ids.js';

test('catalog suggestions use the keyboard and movie pages preserve URL state',async({page})=>{
 await page.goto('/movies');const input=page.getByRole('combobox',{name:'Tìm kiếm phim'});
 await input.fill('God');await expect(page.getByRole('listbox',{name:'Gợi ý phim'}).getByRole('option',{name:'Godzilla Trừ Không'})).toBeVisible();await input.press('ArrowDown');await input.press('Enter');await expect(page).toHaveURL(new RegExp(fixtureId('movie-3')));
 await page.goto('/movies');await expect(page.locator('.poster-catalog article')).toHaveCount(5);await page.getByRole('button',{name:'Trang sau'}).click();await expect(page).toHaveURL(/page=2/);await page.reload();await expect(page.getByRole('navigation',{name:'Phân trang'})).toContainText('Trang 2 / 2');await page.getByRole('button',{name:'Đang chiếu',exact:true}).click();expect(new URL(page.url()).searchParams.has('page')).toBe(false);
});

test('showtime time-slot filtering resets pagination and survives reload',async({page})=>{
 await page.goto('/schedule');await expect(page.getByRole('button',{name:'Trang sau'})).toBeVisible();await page.getByRole('button',{name:'Trang sau'}).click();await expect(page).toHaveURL(/page=2/);
 await page.getByLabel('Khung giờ',{exact:true}).selectOption('night');await expect(page).toHaveURL(/timeSlot=night/);expect(new URL(page.url()).searchParams.has('page')).toBe(false);
 await expect(page.locator('.showtime-button').first()).toBeVisible();for(const text of await page.locator('.showtime-button strong').allTextContents())expect(Number(text.slice(0,2))).toBeGreaterThanOrEqual(22);
 await page.reload();await expect(page.getByLabel('Khung giờ',{exact:true})).toHaveValue('night');await page.screenshot({path:'test-results/sprint2-schedule.png',fullPage:true});
});

test('guest checkout restores a hold after refresh without putting credentials in the URL',async({page})=>{
 await page.goto(`/booking/${fixtureId('show-1-1')}/seats`);await page.getByRole('button',{name:/Ghế A1,/}).click();await page.getByRole('button',{name:'Tiếp tục với 1 ghế'}).click();await expect(page.getByLabel('Họ và tên')).toBeVisible();
 const storage=await page.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage}}));expect(storage).toContain('bk_');expect(page.url()).not.toContain('bk_');
 await page.reload();await expect(page.getByLabel('Họ và tên')).toBeVisible();
});

test('movie suggestions remain usable on mobile and tablet',async({page})=>{
 for(const width of [360,768]){
  await page.setViewportSize({width,height:900});await page.goto('/movies');
  const input=page.getByRole('combobox',{name:'Tìm kiếm phim'});await expect(input).toBeVisible();await input.fill('God');
  await expect(page.getByRole('listbox',{name:'Gợi ý phim'}).getByRole('option',{name:'Godzilla Trừ Không'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:`test-results/sprint2-search-${width}.png`,fullPage:true});await input.press('Escape');
 }
});
