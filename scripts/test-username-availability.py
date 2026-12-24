import asyncio
from playwright.async_api import async_playwright, expect

async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  page=await browser.new_page(viewport={'width':1280,'height':1800})
  page.on('pageerror',lambda e: print('PAGEERROR:',e))
  state={'fail':False,'race':False,'calls':0,'signups':0}
  async def availability(route):
   state['calls']+=1
   value=route.request.post_data_json['username']
   if state['fail']: await route.fulfill(status=503,json={'error':'Unavailable'})
   else: await route.fulfill(status=200,json={'available':value!='taken_name' and not(state['race'] and state['calls']>1)})
  async def auth(route):
   if '/signup' in route.request.url:
    state['signups']+=1
    await route.fulfill(status=200,json={'id':'username-test','email':'username-test@example.com','identities':[]})
   else: await route.fulfill(status=200,json={})
  await page.route('**/auth/v1/**',auth)
  await page.route('**/functions/v1/**',lambda r:r.fulfill(status=200,json={}))
  await page.route('**/functions/v1/username-availability',availability)
  try:
   await page.goto('http://localhost:8080/auth?mode=signup',wait_until='domcontentloaded')
   await page.get_by_label('Name',exact=True).fill('Username Test')
   await page.get_by_label('Email Address',exact=True).fill('username-test@example.com')
   await page.get_by_label('Password',exact=True).fill('Test-only!Password123')
   await page.get_by_label('Confirm Password',exact=True).fill('Test-only!Password123')
   await page.get_by_label('Username',exact=True).fill('TAKEN_NAME')
   await page.clock.install()
   await page.clock.run_for(1000)
   assert state['calls']==0, 'Typing must not request availability'
   await expect(page.get_by_role('status').filter(has_text='Checking username')).to_have_count(0)
   await page.get_by_label('Email Address',exact=True).focus()
   await page.clock.run_for(499)
   assert state['calls']==0, 'Blur must wait 500 milliseconds'
   await page.clock.run_for(1)
   await expect(page.get_by_role('status').filter(has_text='Username is already taken. Choose another.')).to_be_visible()
   await expect(page.get_by_role('button',name='Create Account',exact=True)).to_be_disabled()
   assert state['signups']==0
   print('PASS: taken name is normalized and blocks signup')
   print('PASS: no checking while typing; blur waits 500 milliseconds')
   await expect(page.get_by_label('Email Address',exact=True)).to_have_value('username-test@example.com')
   await expect(page.get_by_label('Password',exact=True)).to_have_value('Test-only!Password123')
   calls_before=state['calls']
   await page.get_by_label('Username',exact=True).fill('cancelled_name')
   await page.get_by_label('Email Address',exact=True).focus()
   await page.clock.run_for(250)
   await page.get_by_label('Username',exact=True).focus()
   await page.clock.run_for(500)
   assert state['calls']==calls_before, 'Returning to Username cancels the delayed check'
   await expect(page.get_by_role('button',name='Create Account',exact=True)).to_be_enabled()
   print('PASS: editing cancels delayed checking and preserves other fields')
   state['fail']=True
   await page.get_by_label('Username',exact=True).fill('check_failure')
   await page.get_by_label('Email Address',exact=True).focus()
   await page.clock.run_for(500)
   await expect(page.get_by_role('status').filter(has_text='Could not check username. Please try again.')).to_be_visible()
   await page.get_by_role('button',name='Create Account',exact=True).click()
   await expect(page.get_by_text('Authentication Error',exact=True)).to_be_visible()
   assert state['signups']==0
   print('PASS: failed check never submits signup')
   state.update(fail=False,race=True,calls=0)
   await page.get_by_label('Username',exact=True).fill('race_name')
   await page.get_by_label('Email Address',exact=True).focus()
   await page.clock.run_for(500)
   await expect(page.get_by_role('status').filter(has_text='Username is available.')).to_be_visible()
   await page.get_by_role('button',name='Create Account',exact=True).click()
   await expect(page.get_by_text('Username is already taken. Choose another.',exact=True)).to_be_visible()
   assert state['signups']==0
   print('PASS: fresh submit check rejects a recently claimed name')
   state['race']=False
   await page.get_by_label('Username',exact=True).fill('available_name')
   await expect(page.get_by_role('button',name='Create Account',exact=True)).to_be_enabled()
   await page.get_by_label('Email Address',exact=True).focus()
   await page.clock.run_for(500)
   await expect(page.get_by_role('status').filter(has_text='Username is available.')).to_be_visible()
   for invalid_email in ['invalid', 'person@example', 'person..name@example.com', 'person@-example.com', '.person@example.com']:
    await page.get_by_label('Email Address',exact=True).fill(invalid_email)
    await page.get_by_label('Password',exact=True).focus()
    await expect(page.get_by_text('Please enter a valid email address',exact=True)).to_be_visible()
    await page.get_by_role('button',name='Create Account',exact=True).click()
    await expect(page.get_by_text('Please enter a valid email address',exact=True)).to_be_visible()
    assert state['signups']==0, 'Invalid email must not submit signup'
   await page.get_by_label('Email Address',exact=True).fill('username-test@example.com')
   await expect(page.get_by_text('Please enter a valid email address',exact=True)).to_have_count(0)
   await page.get_by_label('Password',exact=True).focus()
   await expect(page.get_by_label('Email Address',exact=True)).to_have_attribute('aria-invalid','false')
   print('PASS: invalid email formats rejected on blur and submit; editing clears feedback')
   await page.get_by_role('button',name='Create Account',exact=True).click()
   await expect(page).to_have_url('http://localhost:8080/confirm-signup?email=username-test%40example.com')
   assert state['signups']==1
   print('PASS: available name continues to OTP')
  except Exception:
   print(await page.locator('body').aria_snapshot()); raise
  finally: await browser.close()
asyncio.run(main())
