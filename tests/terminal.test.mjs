import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright-core'

test('Windows terminal runs shells, keeps sessions across pages and starts interactive Codex', { timeout: 90000 }, async () => {
  const root = mkdtempSync(resolve('terminal-test-'))
  const project = join(root, 'test project')
  mkdirSync(project)
  const packaged = process.env.YEMLABS_PACKAGE_EXE
  const clipboardFixture = "'TERMINAL_' + 'PASTE_OK'"
  let previousClipboard
  let app
  try {
    app = await electron.launch({
      ...(packaged ? { executablePath: packaged } : {}),
      args: [...(packaged ? [] : [resolve('.')]), '--user-data-dir=' + join(root, 'storage')]
    })
    const page = await app.firstWindow()
    page.setDefaultTimeout(12000)
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    const nav = (name) => page.locator('.nav-group').getByRole('button', { name, exact: true })
    const active = () => page.locator('.terminal-session:visible')
    const output = () => active().locator('.xterm-rows').innerText()
    const waitFor = async (condition, label) => {
      for (let attempt = 0; attempt < 100; attempt++) {
        if (condition(await output())) return
        await new Promise((resolve) => setTimeout(resolve, 150))
      }
      assert.fail(label + '\n' + await output() + '\n' + (await page.getByRole('alert').allTextContents()).join('\n'))
    }
    await page.getByRole('heading', { name: 'Command center' }).waitFor()
    await page.evaluate((path) => window.studio.saveProject({ name: 'Test workspace', path, agentId: null }), project)
    await page.reload()
    const profile = await page.evaluate(() => window.studio.snapshot())
    assert.ok(profile.dataPath.startsWith(root))

    const showActions = async () => {
      await nav('Projects').click()
      await page.getByRole('button', { name: /Test workspace/ }).click()
      return page.getByRole('region', { name: 'Project actions' })
    }
    let actions = await showActions()
    await actions.getByText(/Add a Gradle or Maven/).waitFor()
    assert.equal(await actions.getByRole('button', { name: 'Build', exact: true }).isEnabled(), false)
    writeFileSync(join(project, 'build.gradle'), '// Terminal fixture\n')
    writeFileSync(join(project, 'gradlew.bat'), '@echo off\r\necho PROJECT_ACTION %*\r\necho PROJECT_FOLDER %CD%\r\nif "%2"=="--stacktrace" exit /b 7\r\nexit /b 0\r\n')
    await actions.getByRole('button', { name: 'Rescan' }).click()
    await actions.getByText('Gradle wrapper').waitFor()
    const shots = process.env.YEMLABS_ACTION_SCREENSHOTS
    if (shots) await page.screenshot({ path: join(shots, '01-project-actions.png') })
    page.once('dialog', modal => modal.dismiss())
    await actions.getByRole('button', { name: 'Clean', exact: true }).click()
    await actions.getByText('Gradle wrapper').waitFor()
    const runAction = async (label, args, code) => {
      if (label === 'Clean') page.once('dialog', modal => modal.accept())
      await actions.getByRole('button', { name: label, exact: true }).click()
      await active().getByText(`Exited (${code})`, { exact: true }).waitFor()
      await waitFor(text => text.includes('PROJECT_ACTION ' + args) && text.includes('test project'),
        'Project wrapper did not run with the expected arguments and folder')
      if (code !== 0) {
        await active().getByLabel('Terminal actions').click()
        await active().getByRole('button', { name: 'Send last error to Codex' }).click()
        await page.getByText('Attached terminal output', { exact: true }).click()
        const excerpt = await page.locator('.attached-output pre').innerText()
        assert.ok(excerpt.includes(project))
        assert.match(excerpt, /exit 7/)
        assert.match(excerpt, /PROJECT_ACTION/)
        assert.doesNotMatch(excerpt, /\x1b\[/)
        await page.getByRole('button', { name: 'Back to Studio' }).click()
        await nav('Terminal').click()
      }
      if (shots && label === 'Test') await page.screenshot({ path: join(shots, '02-test-terminal.png') })
      await active().getByRole('button', { name: 'Close terminal session' }).click()
      actions = await showActions()
    }
    await runAction('Build', 'build', 0)
    const resume = page.getByRole('region', { name: 'Resume work' })
    await resume.getByText('Passed', { exact: true }).waitFor()
    await runAction('Clean', 'clean', 0)
    await runAction('Debug', 'build --stacktrace --info', 7)
    await resume.getByText('Failed (exit 7)', { exact: true }).waitFor()
    await runAction('Test', 'test', 0)
    await resume.getByText('Failed (exit 7)', { exact: true }).waitFor()
    rmSync(join(project, 'gradlew.bat'))
    writeFileSync(join(project, 'pom.xml'), '<project/>')
    writeFileSync(join(project, 'mvnw.cmd'), '@echo off\r\necho PROJECT_ACTION %*\r\necho PROJECT_FOLDER %CD%\r\nexit /b 0\r\n')
    const rescan = actions.getByRole('button', { name: 'Rescan' })
    const canRescan = await rescan.isVisible().catch(() => false) && await rescan.isEnabled().catch(() => false)
    if (canRescan) await rescan.click()
    else { await nav('Overview').click(); actions = await showActions() }
    await actions.getByText('Maven wrapper').waitFor()
    await runAction('Build', 'package', 0)

    await nav('Terminal').click()
    await page.getByLabel('Starting folder').selectOption({ label: 'Test workspace' })
    await page.getByRole('button', { name: 'New terminal' }).click()
    await waitFor((text) => text.includes('PS ') && text.includes('test project>'), 'PowerShell was not shown in the project folder')
    assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1)
    previousClipboard = await app.evaluate(async ({ clipboard }, value) => {
      const before = await clipboard.readText()
      await clipboard.writeText(value)
      return before
    }, clipboardFixture)
    await page.getByRole('button', { name: 'Paste into terminal' }).click()
    await page.waitForFunction(() => document.activeElement?.classList.contains('xterm-helper-textarea'))
    await page.keyboard.press('Enter')
    await waitFor((text) => /TERMINAL_PASTE_OK/.test(text), 'PowerShell did not execute the pasted command')
    await page.getByLabel('Shell', { exact: true }).selectOption('cmd')
    await page.getByRole('button', { name: 'New terminal' }).click()
    await waitFor((text) => /test project>/.test(text), 'Command Prompt was not shown in the project folder')
    await page.keyboard.type('echo CMD_READY')
    await page.keyboard.press('Enter')
    await waitFor((text) => /\nCMD_READY/.test(text), 'Command Prompt did not execute keyboard input')
    await nav('Projects').click()
    await nav('Terminal').click()
    await page.getByRole('button', { name: 'PowerShell session 1' }).click()
    assert.match(await output(), /TERMINAL_PASTE_OK/)
    if (process.env.YEMLABS_SCREENSHOTS) {
      await page.screenshot({ path: join(process.env.YEMLABS_SCREENSHOTS, 'integrated-terminal.png') })
    }

    await page.keyboard.type('exit 7')
    await page.keyboard.press('Enter')
    await active().getByText('Exited (7)', { exact: true }).waitFor()
    await active().getByRole('button', { name: 'Close terminal session' }).click()
    await page.getByRole('button', { name: 'PowerShell session 1' }).waitFor({ state: 'detached' })

    if (process.env.YEMLABS_TEST_CODEX) {
      await nav('Overview').click()
      await page.getByRole('button', { name: 'Quick chat', exact: true }).click()
      const chat = page.getByRole('dialog')
      assert.equal(await chat.getByLabel('Session type').inputValue(), 'chat')
      await chat.getByText('low reasoning', { exact: true }).waitFor()
      await chat.getByLabel('Task description (optional)').fill('Plan a database schema migration with a rollback.')
      await chat.getByText('high reasoning', { exact: true }).waitFor()
      await chat.getByLabel('Reasoning', { exact: true }).selectOption('default')
      await chat.locator('.launch-estimate').getByText('Codex default', { exact: true }).waitFor()
      await chat.getByLabel('Reasoning', { exact: true }).selectOption('auto')
      await chat.getByLabel('Task description (optional)').fill('Explain what an API is in plain English.')
      await chat.getByText('low reasoning', { exact: true }).waitFor()
      if (process.env.YEMLABS_SCREENSHOTS) {
        await chat.getByRole('heading').click()
        await page.screenshot({ path: join(process.env.YEMLABS_SCREENSHOTS, 'auto-adjust.png') })
      }
      await chat.getByRole('button', { name: 'Open terminal' }).press('Enter')
      await page.getByRole('button', { name: 'Codex chat session 2' }).waitFor({ timeout: 20000 })
      await active().getByText('low reasoning', { exact: true }).waitFor()
      await waitFor((text) => /openai codex|trust.*(directory|folder)|codex [a-z]|do you trust/i.test(text)
        && !/error parsing|unexpected argument|not a terminal/i.test(text), 'Low-effort Codex chat did not reach the interactive UI')

      await nav('Overview').click()
      await page.getByRole('button', { name: 'Launch Codex', exact: true }).click()
      await page.getByRole('dialog').getByLabel('Project folder', { exact: true }).selectOption({ label: 'Test workspace' })
      await page.getByRole('dialog').getByLabel('Task description (optional)').fill('Find the root cause of a race condition.')
      await page.getByRole('dialog').getByText('high reasoning', { exact: true }).waitFor()
      await page.getByRole('dialog').getByRole('button', { name: 'Open terminal' }).press('Enter')
      try {
        await page.getByRole('button', { name: 'Codex session 3' }).waitFor({ timeout: 20000 })
      } catch (error) {
        throw new Error('Codex tab did not open. ' + (await page.getByRole('alert').allTextContents()).join(' '), { cause: error })
      }
      await waitFor((text) => /openai codex|trust.*(directory|folder)|codex [a-z]|do you trust/i.test(text)
        && !/error parsing|unexpected argument|not a terminal/i.test(text), 'Codex did not reach the interactive UI')
      assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1)
      assert.equal(await active().getByText('Running', { exact: true }).count(), 1)
      await active().getByText('high reasoning', { exact: true }).waitFor()
    }
    assert.equal(errors.length, 0, errors.join('\n'))
  } finally {
    if (app && previousClipboard !== undefined) {
      await app.evaluate(async ({ clipboard }, [test, before]) => {
        if (await clipboard.readText() === test) await clipboard.writeText(before)
      }, [clipboardFixture, previousClipboard]).catch(() => {})
    }
    await app?.close().catch(() => {})
    rmSync(root, { recursive: true, force: true, maxRetries: 15, retryDelay: 100 })
  }
})

