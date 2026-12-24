"""Browser regression check; mocked Auth requests never create accounts or send email."""
import asyncio
from pathlib import Path
from playwright.async_api import async_playwright, expect

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        page = await browser.new_page(viewport={"width": 1280, "height": 1800})
        page.on('pageerror', lambda e: print('PAGEERROR:', e))
        requests = []

        async def auth(route):
            endpoint = route.request.url.split('/auth/v1/')[1].split('?')[0]
            body = route.request.post_data_json or {}
            requests.append((endpoint, body))
            if endpoint == 'signup':
                await route.fulfill(status=200, json={"id": "otp-test-user", "email": "otp-test@example.com", "identities": []})
            elif endpoint == 'verify' and body.get('token') == '111111':
                await route.fulfill(status=403, json={"code": "otp_expired", "msg": "Token has expired or is invalid"})
            elif endpoint == 'verify':
                await route.fulfill(status=200, json={"user": {"id": "otp-test-user", "email": "otp-test@example.com"}})
            else:
                await route.fulfill(status=200, json={})

        await page.route('**/auth/v1/**', auth)
        await page.route('**/functions/v1/**', lambda r: r.fulfill(status=200, json={}))
        await page.route('**/functions/v1/username-availability', lambda r: r.fulfill(status=200, json={'available': True}))
        try:
            await page.goto('http://localhost:8080/confirm-signup?preview=confirmed', wait_until='domcontentloaded')
            await expect(page.get_by_role('heading', name='Confirm your email', exact=True)).to_be_visible()
            await expect(page.get_by_role('heading', name='Email confirmed', exact=True)).to_have_count(0)
            await expect(page.get_by_text('Preview only — no account has been verified.', exact=True)).to_have_count(0)
            assert not any(endpoint == 'verify' for endpoint, _ in requests)
            print('PASS: old preview link cannot display confirmation success or verify an account')
            await page.goto('http://localhost:8080/auth?mode=signup', wait_until='domcontentloaded')
            await page.get_by_label('Name', exact=True).fill('OTP Test')
            await page.get_by_label('Username', exact=True).fill('otp_test')
            await page.get_by_label('Email Address', exact=True).fill('otp-test@example.com')
            await page.get_by_label('Password', exact=True).fill('Test-only!Password123')
            await page.get_by_label('Confirm Password', exact=True).fill('Test-only!Password123')
            await page.get_by_role('button', name='Create Account', exact=True).click()
            await expect(page).to_have_url('http://localhost:8080/confirm-signup?email=otp-test%40example.com')
            await expect(page.get_by_label('Email', exact=True)).to_have_value('otp-test@example.com')
            await expect(page.get_by_role('heading', name='Confirm your email', exact=True)).to_be_visible()
            assert any(endpoint == 'signup' for endpoint, _ in requests)
            print('PASS: signup opens verification rather than dashboard')
            await page.get_by_label('Confirmation code', exact=True).fill('111111')
            await page.get_by_role('button', name='Confirm email address', exact=True).click()
            await expect(page.get_by_role('alert')).to_have_text('Token has expired or is invalid')
            await expect(page.get_by_role('heading', name='Confirm your email', exact=True)).to_be_visible()
            print('PASS: invalid OTP keeps account on verification screen')
            await page.get_by_label('Confirmation code', exact=True).fill('222222')
            await page.get_by_role('button', name='Confirm email address', exact=True).click()
            await expect(page.get_by_role('heading', name='Email confirmed', exact=True)).to_be_visible()
            assert any(endpoint == 'verify' and body.get('type') == 'email' and body.get('email') == 'otp-test@example.com' and body.get('token') == '222222' for endpoint, body in requests)
            await expect(page).to_have_url('http://localhost:8080/auth?mode=signin')
            print('PASS: accepted OTP returns to sign in')
        except Exception:
            print('FAILED at', page.url)
            print(await page.locator('body').aria_snapshot())
            await page.screenshot(path='/tmp/browser/signup-otp/failure.png')
            raise
        finally:
            await browser.close()

asyncio.run(main())
