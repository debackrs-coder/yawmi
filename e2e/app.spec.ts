import { expect, test, type Page } from '@playwright/test';

const uniqueTitle = () => `مهمة تجريبية ${Date.now()}`;

async function todayWeekday(page: Page): Promise<number> {
  return page.evaluate(() => new Date().getDay());
}

test.describe('يومي — الوظائف الأساسية', () => {
  test('الرئيسية تعرض التاريخ والعداد وجدول اليوم', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'يومي — الرئيسية' })).toBeVisible();
    await expect(page.getByText('جدول اليوم')).toBeVisible();
    await expect(page.locator('.countdown').first()).toBeVisible();
    await expect(page.locator('.countdown').first()).toContainText(/\d{2}:\d{2}:\d{2}/);
    await expect(page.getByText('إنجاز اليوم')).toBeVisible();
    const title = await page.locator('h1').first().textContent();
    expect(title?.length).toBeGreaterThan(3);
    expect(errors).toEqual([]);
  });

  test('إضافة مهمة ثم حفظها بعد إعادة التحميل ثم حذفها', async ({ page }) => {
    const day = await todayWeekday(page);
    await page.goto(`/task/?day=${day}`);
    const title = uniqueTitle();
    await page.getByTestId('task-title-input').fill(title);
    await page.getByTestId('task-start-input').fill('08:00');
    await page.getByTestId('task-end-input').fill('08:40');
    await page.getByTestId('task-save').click();

    await page.waitForURL(/\/schedule\/?$/);
    await expect(page.getByText(title).first()).toBeVisible();

    await page.reload();
    await expect(page.getByText(title).first()).toBeVisible();

    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: `حذف ${title}` }).click();
    await expect(page.getByText(title)).toHaveCount(0);

    await page.reload();
    await expect(page.getByText(title)).toHaveCount(0);
  });

  test('تعديل مهمة موجودة', async ({ page }) => {
    const day = await todayWeekday(page);
    await page.goto(`/task/?day=${day}`);
    const title = uniqueTitle();
    await page.getByTestId('task-title-input').fill(title);
    await page.getByTestId('task-start-input').fill('09:10');
    await page.getByTestId('task-end-input').fill('09:40');
    await page.getByTestId('task-save').click();
    await page.waitForURL(/\/schedule\/?$/);

    await page.getByRole('link', { name: `تعديل ${title}` }).click();
    await page.getByTestId('task-title-input').fill(`${title} معدلة`);
    await page.getByTestId('task-save').click();
    await page.waitForURL(/\/schedule\/?$/);
    await expect(page.getByText(`${title} معدلة`).first()).toBeVisible();

    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: `حذف ${title} معدلة` }).click();
  });

  test('الجدول الأسبوعي يعرض سبعة أيام', async ({ page }) => {
    await page.goto('/schedule/');
    const days = ['سبت', 'أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة'];
    for (const day of days) {
      await expect(page.getByRole('button', { name: new RegExp(`^${day}`) }).first()).toBeVisible();
    }
    await expect(page.getByText('لمحة عن الأسبوع')).toBeVisible();
    await expect(page.getByText('تسميع القرآن').first()).toBeVisible();
  });

  test('نسخ جدول يوم إلى يوم آخر', async ({ page }) => {
    await page.goto('/schedule/');
    await page.getByRole('button', { name: 'نسخ اليوم' }).click();
    await expect(page.getByText(/اختر|نسخ جدول/).first()).toBeVisible();
    // اختيار أول يوم مختلف ثم النسخ
    const target = page.getByRole('button', { name: /^(الأحد|الاثنين|الثلاثاء|الأربعاء|الخميس|الجمعة|السبت)$/ }).first();
    await target.click();
    await page.getByRole('button', { name: 'تأكيد النسخ' }).click();
    await expect(page.getByText(/تم نسخ جدول/)).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: 'نسخ اليوم' })).toBeVisible();
  });

  test('الإحصائيات تعرض البطاقات والالتزام', async ({ page }) => {
    await page.goto('/stats/');
    await expect(page.getByRole('heading', { name: 'الإحصائيات' })).toBeVisible();
    await expect(page.getByText('نسبة الالتزام')).toBeVisible();
    await expect(page.getByText('وقت المذاكرة')).toBeVisible();
    await expect(page.getByText('وقت المراجعة')).toBeVisible();
    await expect(page.getByText('وقت العمل الحر')).toBeVisible();
  });

  test('تبديل المظهر وحفظه بعد إعادة التحميل', async ({ page }) => {
    await page.goto('/settings/');
    await page.getByRole('button', { name: 'فاتح' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.getByRole('button', { name: 'داكن' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });

  test('تصدير نسخة احتياطية واستيرادها', async ({ page }) => {
    await page.goto('/settings/');
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'تصدير نسخة احتياطية' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^yawmi-backup-\d{4}-\d{2}-\d{2}\.json$/);

    const path = await download.path();
    expect(path).toBeTruthy();
    await page.setInputFiles('input[type="file"]', path!);
    await expect(page.getByText('تم استيراد النسخة الاحتياطية واستبدال البيانات.')).toBeVisible();
  });

  test('التنبيهات: طلب الصلاحية أو توضيح القيود', async ({ page }) => {
    await page.goto('/settings/');
    await expect(page.getByText('حدود مهمة يجب معرفتها')).toBeVisible();
    await expect(page.getByText(/خادم Push/)).toBeVisible();
  });

  test('العمل دون إنترنت بعد أول زيارة', async ({ page, context }) => {
    await page.goto('/');
    await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) throw new Error('no sw');
      await navigator.serviceWorker.ready;
    });
    await page.waitForFunction(async () => {
      const names = await caches.keys();
      if (!names.length) return false;
      const cache = await caches.open(names[0]);
      return (await cache.keys()).length > 8;
    });
    await page.reload();
    await context.setOffline(true);
    try {
      await page.reload();
      await expect(page.getByText('جدول اليوم')).toBeVisible();
      await expect(page.locator('.countdown').first()).toBeVisible();

      await page.goto('/schedule/');
      await expect(page.getByText('لمحة عن الأسبوع')).toBeVisible();
    } finally {
      await context.setOffline(false);
    }
  });

  test('manifest وService Worker جاهزان', async ({ page, request }) => {
    const manifest = await request.get('/manifest.webmanifest');
    expect(manifest.ok()).toBe(true);
    const json = await manifest.json();
    expect(json.name).toContain('يومي');
    expect(json.display).toBe('standalone');
    expect(json.dir).toBe('rtl');
    expect(json.icons.length).toBeGreaterThanOrEqual(3);

    await page.goto('/');
    const registered = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      return Boolean(reg);
    });
    expect(registered).toBe(true);
  });

  test('التصميم متجاوب: شريط سفلي على الهاتف وشريط علوي على الكمبيوتر', async ({ page }) => {
    await page.goto('/');
    const viewport = page.viewportSize();
    const mobile = (viewport?.width ?? 0) < 1024;
    if (mobile) {
      await expect(page.getByRole('navigation').last()).toBeVisible();
      await expect(page.getByRole('link', { name: 'الجدول' }).last()).toBeVisible();
    } else {
      await expect(page.getByRole('link', { name: 'مهمة جديدة' })).toBeVisible();
    }
    await expect(page.getByText('إنجاز اليوم')).toBeVisible();
  });
});
