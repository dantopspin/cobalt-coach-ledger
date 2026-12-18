import XCTest

final class CoachLedgerUITests: XCTestCase {
    @MainActor
    func testFirstRunPackageLessonPaymentRefundAndPersistence() throws {
        continueAfterFailure = false
        let app = launch(id: UUID().uuidString)
        XCTAssertTrue(element("onboarding.start", in: app).waitForExistence(timeout: 10))
        capture("Welcome", app: app)
        tap("onboarding.start", in: app)
        tap("onboarding.addStudent", in: app)
        let save = element("editor.save", in: app)
        XCTAssertTrue(save.waitForExistence(timeout: 10))
        XCTAssertFalse(save.isEnabled, "A student needs a name")
        fill("student.name", with: "Maya Chen", in: app)
        fill("student.rate", with: "80", in: app)
        tap("editor.save", in: app)
        openStudent(in: app)
        capture("Student profile", app: app)

        tap("student.addPackage", in: app)
        fill("package.price", with: "800", in: app)
        tap("editor.save", in: app)
        tap("student.payment", in: app)
        assertField("payment.amount", equals: "800", in: app)
        fill("payment.amount", with: "300", in: app)
        tap("editor.save", in: app)

        tap("student.book", in: app)
        tap("lesson.package", in: app)
        let package = app.buttons.matching(NSPredicate(format: "label CONTAINS[c] %@", "10 lessons")).firstMatch
        XCTAssertTrue(package.waitForExistence(timeout: 10))
        package.tap()
        tap("editor.save", in: app)

        let lesson = prefix("lesson.row.", in: app)
        reveal(lesson, in: app)
        lesson.tap()
        tap("lesson.complete", in: app)
        XCTAssertTrue(element("lesson.undo", in: app).waitForExistence(timeout: 10))
        app.navigationBars.buttons.element(boundBy: 0).tap()
        let remaining = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS[c] %@", "9 remaining")).firstMatch
        reveal(remaining, in: app)
        capture("Package after completion", app: app)

        // A second, standalone lesson competes with the unpaid package.
        // The lesson-specific payment action MUST select the $80 lesson, not the $500 package.
        tap("student.book", in: app)
        fill("lesson.location", with: "Court B", in: app)
        tap("editor.save", in: app)
        let standalone = prefix("lesson.row.", containing: "Court B", in: app)
        reveal(standalone, in: app)
        standalone.tap()
        tap("lesson.payment", in: app)
        assertField("payment.amount", equals: "80", in: app)
        capture("Lesson-specific payment", app: app)
        tap("editor.save", in: app)

        let refund = prefix("payment.refund.", in: app)
        reveal(refund, in: app)
        refund.tap()
        assertField("refund.amount", equals: "80", in: app)
        fill("refund.amount", with: "20", in: app)
        tap("editor.save", in: app)
        let refunded = app.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] %@", "Refunded")).firstMatch
        reveal(refunded, in: app)
        XCTAssertTrue(refunded.label.contains("20"))

        // Real disk persistence, with the same isolated test ledger on relaunch.
        app.terminate()
        app.launch()
        XCTAssertTrue(app.tabBars.buttons["Students"].waitForExistence(timeout: 10))
        openStudent(in: app)
        let persisted = prefix("lesson.row.", containing: "Court B", in: app)
        reveal(persisted, in: app)
        persisted.tap()
        let refundAfterLaunch = app.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] %@", "Refunded")).firstMatch
        reveal(refundAfterLaunch, in: app)
        XCTAssertTrue(refundAfterLaunch.label.contains("20"))
        capture("Persisted lesson and refund", app: app)
    }

    @MainActor
    func testEmptyScheduleRoutesToStudentAndCancelDoesNotCreateRecord() throws {
        continueAfterFailure = false
        let app = launch(id: UUID().uuidString)
        tap("onboarding.start", in: app)
        tap("onboarding.explore", in: app)
        XCTAssertTrue(app.tabBars.buttons["Schedule"].waitForExistence(timeout: 10))
        app.tabBars.buttons["Schedule"].tap()
        tap("schedule.add", in: app)
        XCTAssertTrue(element("student.name", in: app).waitForExistence(timeout: 10))
        app.navigationBars.buttons["Cancel"].tap()
        app.tabBars.buttons["Students"].tap()
        XCTAssertTrue(app.staticTexts["No students"].waitForExistence(timeout: 10))
    }

    @MainActor
    func testSettingsAndPreviousBackupRecovery() throws {
        continueAfterFailure = false
        let app = launch(id: UUID().uuidString)
        tap("onboarding.start", in: app)
        tap("onboarding.explore", in: app)

        tap("today.settings", in: app)
        fill("settings.name", with: "Coach Test", in: app)
        tap("settings.done", in: app)
        tap("today.settings", in: app)
        assertField("settings.name", equals: "Coach Test", in: app)
        fill("settings.name", with: "Discard this", in: app)
        app.navigationBars.buttons["Cancel"].tap()
        tap("today.settings", in: app)
        assertField("settings.name", equals: "Coach Test", in: app)
        app.navigationBars.buttons["Cancel"].tap()

        app.tabBars.buttons["Students"].tap()
        tap("students.add", in: app)
        fill("student.name", with: "First Student", in: app)
        tap("editor.save", in: app)
        let first = prefix("student.row.", containing: "First Student", in: app)
        reveal(first, in: app)
        tap("students.add", in: app)
        fill("student.name", with: "Second Student", in: app)
        tap("editor.save", in: app)
        let second = prefix("student.row.", containing: "Second Student", in: app)
        reveal(second, in: app)

        app.tabBars.buttons["Today"].tap()
        tap("today.settings", in: app)
        tap("recovery.previous", in: app)
        let confirm = app.buttons["Recover previous backup"]
        XCTAssertTrue(confirm.waitForExistence(timeout: 10))
        confirm.tap()
        // Done stays disabled during restore, then becomes available after the committed recovery.
        let done = element("settings.done", in: app)
        let ready = XCTNSPredicateExpectation(predicate: NSPredicate(format: "enabled == true"), object: done)
        XCTAssertEqual(XCTWaiter.wait(for: [ready], timeout: 10), .completed)
        tap("settings.done", in: app)
        app.tabBars.buttons["Students"].tap()
        XCTAssertTrue(first.waitForExistence(timeout: 10))
        XCTAssertFalse(second.exists, "Previous backup must not include the second student")
        capture("Previous backup restored", app: app)
    }

    @MainActor
    private func launch(id: String) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchEnvironment["COACH_LEDGER_UI_TEST_ID"] = id
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        return app
    }

    @MainActor
    private func element(_ id: String, in app: XCUIApplication) -> XCUIElement {
        app.descendants(matching: .any).matching(identifier: id).firstMatch
    }

    @MainActor
    private func prefix(_ id: String, containing text: String? = nil, in app: XCUIApplication) -> XCUIElement {
        let predicate: NSPredicate
        if let text {
            predicate = NSPredicate(format: "identifier BEGINSWITH %@ AND label CONTAINS[c] %@", id, text)
        } else {
            predicate = NSPredicate(format: "identifier BEGINSWITH %@", id)
        }
        return app.descendants(matching: .any).matching(predicate).firstMatch
    }

    @MainActor
    private func reveal(_ item: XCUIElement, in app: XCUIApplication, file: StaticString = #filePath, line: UInt = #line) {
        for _ in 0..<5 {
            if item.waitForExistence(timeout: 2), item.isHittable { return }
            app.swipeUp()
        }
        for _ in 0..<7 {
            if item.waitForExistence(timeout: 2), item.isHittable { return }
            app.swipeDown()
        }
        XCTAssertTrue(item.exists && item.isHittable, "Element is not reachable: \\(item)", file: file, line: line)
    }

    @MainActor
    private func tap(_ id: String, in app: XCUIApplication, file: StaticString = #filePath, line: UInt = #line) {
        let item = element(id, in: app)
        reveal(item, in: app, file: file, line: line)
        item.tap()
    }

    @MainActor
    private func fill(_ id: String, with text: String, in app: XCUIApplication, file: StaticString = #filePath, line: UInt = #line) {
        let field = app.textFields.matching(identifier: id).firstMatch
        reveal(field, in: app, file: file, line: line)
        field.tap()
        if let value = field.value as? String, value != field.placeholderValue, !value.isEmpty {
            field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: value.count))
        }
        field.typeText(text)
    }

    @MainActor
    private func assertField(_ id: String, equals expected: String, in app: XCUIApplication, file: StaticString = #filePath, line: UInt = #line) {
        let field = app.textFields.matching(identifier: id).firstMatch
        reveal(field, in: app, file: file, line: line)
        let predicate = NSPredicate(format: "value == %@", expected)
        let expectation = XCTNSPredicateExpectation(predicate: predicate, object: field)
        XCTAssertEqual(XCTWaiter.wait(for: [expectation], timeout: 10), .completed, file: file, line: line)
    }

    @MainActor
    private func capture(_ name: String, app: XCUIApplication) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    @MainActor
    private func openStudent(in app: XCUIApplication) {
        app.tabBars.buttons["Students"].tap()
        let student = prefix("student.row.", in: app)
        reveal(student, in: app)
        student.tap()
        XCTAssertTrue(app.navigationBars["Maya Chen"].waitForExistence(timeout: 10))
    }
}
