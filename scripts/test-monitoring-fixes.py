"""Regression checks with isolated mocked Auth/API state; never deletes real accounts."""
import asyncio
import base64
import json
import time
from pathlib import Path
from playwright.async_api import async_playwright, expect

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        page = await browser.new_page(viewport={'width': 1280, 'height': 1800})
        page.on('pageerror', lambda e: print('PAGEERROR:', e))
        user = {'id': '11111111-1111-4111-8111-111111111111', 'email': 'monitoring-test@example.com', 'aud': 'authenticated', 'role': 'authenticated', 'user_metadata': {}}
        encode = lambda obj: base64.urlsafe_b64encode(json.dumps(obj).encode()).decode().rstrip('=')
        token = encode({'alg': 'HS256', 'typ': 'JWT'}) + '.' + encode({'sub': user['id'], 'exp': int(time.time()) + 3600}) + '.test'
        entry = {'id': '22222222-2222-4222-8222-222222222222', 'description': 'Year regression asset', 'category': 'Bank Account', 'amount': 100, 'cash': 100, 'investment': 0, 'current_value': 100, 'month': 'December', 'month_number': 12, 'year': 2025}
        updates = []
        deletes = []
        fail_delete = True

        async def auth(route):
            endpoint = route.request.url.split('/auth/v1/')[1].split('?')[0]
            if endpoint == 'token':
                await route.fulfill(json={'access_token': token, 'refresh_token': 'mock-refresh', 'expires_in': 3600, 'token_type': 'bearer', 'user': user})
            elif endpoint == 'user':
                await route.fulfill(json=user)
            else:
                await route.fulfill(json={})

        async def api(route):
            path = route.request.url.split('/functions/v1/')[1].split('?')[0]
            method = route.request.method
            if path == 'user-api/delete-account':
                deletes.append(method)
                if fail_delete:
                    await route.fulfill(status=500, json={'error': 'Could not delete your account. Please try again.'})
                else:
                    await route.fulfill(json={'message': 'Your account has been deleted successfully.'})
            elif path == 'user-api/profile':
                await route.fulfill(json={'data': {'name': 'Monitoring Test', 'username': 'monitoring_test'}})
            elif path == 'financial-api/' + entry['id'] and method == 'PUT':
                payload = route.request.post_data_json
                updates.append(payload)
                entry.update(payload)
                await route.fulfill(json={'data': entry})
            elif path == 'financial-api/all':
                await route.fulfill(json={'data': [entry]})
            elif path == 'financial-api/titles':
                await route.fulfill(json={'data': [entry['description']]})
            elif path == 'admin-settings':
                await route.fulfill(json={'demo_editable': False, 'is_creator': False})
            else:
                await route.fulfill(json={'data': {}})

        await page.route('**/auth/v1/**', auth)
        await page.route('**/functions/v1/**', api)
        try:
            await page.goto('http://localhost:8080/auth?mode=signin&next=%2Fstatistics', wait_until='domcontentloaded')
            own = page.get_by_role('button', name='Sign in with your own account', exact=True)
            if await own.count():
                await own.click()
            await page.get_by_label('Email Address', exact=True).fill(user['email'])
            await page.get_by_label('Password', exact=True).fill('Mock-only!Password123')
            await page.locator('form').get_by_role('button', name='Sign In', exact=True).click()
            await expect(page).to_have_url('http://localhost:8080/statistics')
            await page.get_by_role('cell', name=entry['description'], exact=True).click()
            await expect(page.get_by_role('heading', name='Edit Financial Entry', exact=True)).to_be_visible()
            guide = page.get_by_role('button', name='Close guide', exact=True)
            await expect(guide).to_be_visible()
            await guide.click()
            await page.get_by_role('combobox').filter(has_text='December').click()
            await page.get_by_role('option', name='January', exact=True).click()
            await page.get_by_role('combobox').filter(has_text='2025').click()
            await page.get_by_role('option', name='2026', exact=True).click()
            await page.get_by_role('button', name='Update Particular', exact=True).click()
            await expect(page).to_have_url('http://localhost:8080/statistics')
            await expect(page.get_by_role('cell', name=entry['description'], exact=True)).to_be_visible()
            assert len(updates) == 1 and updates[0]['year'] == 2026 and updates[0]['month'] == 'January' and updates[0]['month_number'] == 1, updates
            await expect(page.get_by_role('combobox').filter(has_text='Jan-2026')).to_be_visible()
            print('PASS: editing December 2025 to January 2026 submits year/month and displays Jan-2026')
            await page.goto('http://localhost:8080/settings', wait_until='domcontentloaded')
            await page.get_by_role('button', name='Delete Account', exact=True).click()
            await page.get_by_role('button', name='Yes, delete my account', exact=True).click()
            await expect(page.get_by_text('Could not delete your account. Please try again.', exact=True)).to_be_visible()
            await expect(page).to_have_url('http://localhost:8080/settings')
            await expect(page.get_by_text('Your account has been deleted successfully', exact=True)).to_have_count(0)
            print('PASS: deletion failure leaves user signed in and never shows success')
            fail_delete = False
            await page.get_by_role('button', name='Delete Account', exact=True).click()
            await page.get_by_role('button', name='Yes, delete my account', exact=True).click()
            await expect(page).to_have_url('http://localhost:8080/auth')
            assert deletes == ['DELETE', 'DELETE'], deletes
            print('PASS: successful server deletion clears local login and returns to auth')
        except Exception:
            print('FAILED at', page.url)
            print(await page.locator('body').aria_snapshot())
            await page.screenshot(path='/tmp/browser/monitoring-fixes/failure.png')
            raise
        finally:
            await browser.close()

asyncio.run(main())
