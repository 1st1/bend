import {test,expect} from '@playwright/test';

test('native menu actions route to the key window; sessions restore independently and pins veto close',async({page})=>{
  await page.goto('/?app');
  const commands=page.getByRole('navigation',{name:'Application commands'});
  const command=name=>commands.getByRole('button',{name,exact:true}).click();
  const frame=i=>page.frameLocator('.desktop-window iframe').nth(i);
  const first=frame(0),second=frame(1);
  await expect(first.getByLabel('Address or search')).toBeVisible();
  await first.getByLabel('Address or search').press('Escape');
  await command('Split Right');
  await expect(first.locator('.canvas .pane')).toHaveCount(2);
  await first.getByLabel('Address or search').press('Escape');
  await expect(first.locator('.canvas .pane')).toHaveCount(1);
  await command('Split Right');
  await first.getByLabel('Address or search').fill('bend://guide');
  await first.getByLabel('Address or search').press('Enter');
  await command('New Window');
  await expect(second.getByLabel('Address or search')).toBeVisible();
  await second.getByLabel('Address or search').press('Escape');
  await expect(second.locator('.canvas .pane')).toHaveCount(1);
  await command('New Tab');
  await expect(second.locator('.tabrow')).toHaveCount(2);
  await expect(first.locator('.tabrow')).toHaveCount(1);
  await second.getByLabel('Address or search').press('Escape');
  await expect(second.locator('.tabrow')).toHaveCount(1);
  await command('New Tab');
  await second.getByLabel('Address or search').fill('bend://guide');
  await second.getByLabel('Address or search').press('Enter');
  await page.getByLabel('Active window').selectOption({label:'Window 1'});
  // The selector has DOM focus in the parent document. Chrome must reflect
  // the key Bend window even when neither guest document owns keyboard input.
  await expect(first.locator('.browser')).toHaveAttribute('data-key','true');
  await expect(second.locator('.browser')).toHaveAttribute('data-key','false');
  await expect(second.locator('.tabrow.selected')).toHaveCSS('box-shadow','none');
  await expect(second.locator('.side-head .lights i').first()).toHaveCSS('box-shadow','none');
  await expect(first.locator('.side-head .lights i').first()).toHaveCSS('background-color','rgb(255, 95, 87)');
  await command('Split Below');
  await expect(first.locator('.canvas .pane')).toHaveCount(3);
  await page.getByLabel('Active window').selectOption({label:'Window 2'});
  await expect(first.locator('.browser')).toHaveAttribute('data-key','false');
  await expect(second.locator('.browser')).toHaveAttribute('data-key','true');
  await second.locator('.tabrow.selected .tab-select').click({modifiers:['Alt']});
  await command('Close Window');
  await expect(page.getByRole('status')).toContainText('Unpin');
  await page.reload();
  await expect(first.locator('.canvas .pane')).toHaveCount(3);
  await expect(second.locator('.tabrow')).toHaveCount(2);
  await second.getByRole('button',{name:'Unpin tab',exact:true}).click();
  await command('Close Window');
  await expect(page.locator('.desktop-window')).toHaveCount(1);
  await command('Close Tab');
  await expect(first.locator('.canvas .pane')).toHaveCount(1);
  await command('Reopen Closed Pane or Tab');
  await expect(first.locator('.canvas .pane')).toHaveCount(3);
  await expect(commands.getByRole('button',{name:'Reopen Closed Pane or Tab'})).toBeDisabled();
});

test('a link window opens alongside its source in the simulated desktop',async({page})=>{
  await page.goto('/?app');
  const frame=i=>page.frameLocator('.desktop-window iframe').nth(i);
  const address=frame(0).getByLabel('Address or search');await address.fill('https://field.example/notes');await address.press('Enter');
  await frame(0).getByRole('button',{name:'Open the ridge survey'}).click({button:'right'});
  await frame(0).getByRole('menuitem',{name:'Open Link in New Window'}).click();
  await expect(frame(1).locator('.pane.active h2')).toContainText('North traverse');
  await expect(frame(0).locator('.pane.active h2')).toContainText('Reading');
  await page.reload();
  await expect(frame(1).locator('.pane.active h2')).toContainText('North traverse');
});
