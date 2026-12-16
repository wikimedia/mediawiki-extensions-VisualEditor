/*!
 * VisualEditor Template Dialog and Transclusion Dialog tests
 *
 * @copyright See AUTHORS.txt
 */

{
	QUnit.module( 've.ui.MWTransclusionDialog', ve.test.utils.newMwEnvironment() );

	const createFragmentFromDoc = function ( doc ) {
		// convert doc to something ui magical
		const surface = new ve.dm.Surface( doc );
		// VE block from surface
		const fragment = surface.getLinearFragment( new ve.Range( 1 ) );

		// return fragment as data for the dialog
		return { fragment };
	};

	QUnit.test( 'onReplacePart', ( assert ) => {
		// don't kill test until this promise is resolved, to allow the async workflow to complete
		const done = assert.async();
		const resolved = ve.createDeferred().resolve().promise();

		// new wiki page and fragment
		const doc = ve.dm.Document.static.newBlankDocument();
		const fragment = createFragmentFromDoc( doc );

		// new popup window
		const dialog = new ve.ui.MWTransclusionDialog();
		const windowManager = new OO.ui.WindowManager();
		windowManager.addWindows( [ dialog ] );
		const windowInstance = windowManager.openWindow( dialog, fragment );

		const promises = [];

		let opened = false;
		promises.push( windowInstance.opened.then( () => {
			opened = true;
			const transclusion = dialog.transclusionModel;
			// mock api call with template data for Test
			const templateData = {
				title: 'Template:Test',
				params: {
					Blub: {
						label: 'Blub',
						description: 'blub',
						type: 'string',
						required: true
					},
					Foo: {
						label: 'Foo',
						description: 'Foo',
						type: 'string',
						required: true
					}
				}
			};
			ve.init.platform.templateDataCache.set( { 'Template:Test': templateData } );

			// add a template with an undocumented parameter to the dialog
			const data = {
				target: {
					title: 'Template:Test',
					wt: 'Test',
					href: 'Template:Test'
				},
				params: {
					test: {
					}
				},
				i: 0
			};
			const template = ve.dm.MWTemplateModel.newFromData( transclusion, data );

			// change transclusion model (onReplacePart happens automatically)
			transclusion.addPart( template ).then( () => {
				// checking for parameter checkboxes
				// (should be 3: 2 predefined and 1 undocumented)
				assert.strictEqual(
					dialog.$element.find( '.ve-ui-mwTransclusionOutlineParameterWidget' ).length, 3,
					'Parameter widgets rendered'
				);
				dialog.close();
			} );
		}, () => resolved ) );

		let closed = false;
		promises.push( windowInstance.closed.then( () => {
			closed = true;
		}, () => resolved ) );

		ve.promiseAll( promises ).then( () => {
			assert.true( opened, 'Dialog opened' );
			assert.true( closed, 'Dialog closed' );
			done();
		} );
	} );
}

{
	/**
	 * @param {string} name Parameter name
	 * @param {string} [value] Value of the parameter
	 * @return {ve.dm.MWParameterModel}
	 */
	const makeParameter = ( name, value = '' ) => {
		const template = new ve.dm.MWTemplateModel( new ve.dm.MWTransclusionModel(), {} );
		template.getSpec().setTemplateData( {
			params: { url: { type: 'url' }, title: {} }
		} );
		return new ve.dm.MWParameterModel( template, name, value );
	};

	/**
	 * A template dialog with only what adding a parameter needs
	 *
	 * @param {boolean} [readOnly]
	 * @return {ve.ui.MWTemplateDialog}
	 */
	const makeDialog = ( readOnly = false ) => Object.assign( Object.create( ve.ui.MWTemplateDialog.prototype ), {
		$overlay: $( '<div>' ),
		loaded: false,
		originalValues: new Map(),
		setUpParameterPages: new Set(),
		bookletLayout: { addPages: () => {} },
		transclusionModel: { getIndex: () => 0 },
		isReadOnly: () => readOnly,
		onHasValueChange: () => {},
		pushPending: () => {},
		popPending: () => {}
	} );

	/**
	 * Add pages to a dialog, and give them to a handler of templateParameterPageSetup
	 *
	 * @param {ve.ui.MWTemplateDialog} dialog
	 * @param {Function} handler
	 * @param {...ve.dm.MWParameterModel} parameters
	 * @return {ve.ui.MWParameterPage[]}
	 */
	const addPages = ( dialog, handler, ...parameters ) => {
		const pages = [];
		dialog.bookletLayout = {
			addPages: ( added ) => pages.push( ...added ),
			stackLayout: { getItems: () => pages }
		};
		ve.init.target.on( 'templateParameterPageSetup', handler );
		try {
			parameters.forEach( ( parameter ) => dialog.onAddParameter( parameter ) );
		} finally {
			ve.init.target.off( 'templateParameterPageSetup', handler );
		}
		return pages;
	};

	QUnit.test( 'templateParameterPageSetup event', async function ( assert ) {
		const handler = this.sandbox.spy(),
			url = makeParameter( 'url', 'https://example.org/old' );

		addPages( makeDialog( true ), handler, url );
		assert.true( handler.notCalled, 'not fired when the dialog is read-only' );

		const dialog = makeDialog(),
			[ titlePage, urlPage ] = addPages( dialog, handler, makeParameter( 'title', 'A title' ), url );
		assert.strictEqual( handler.callCount, 2, 'fired for each parameter' );
		assert.strictEqual( handler.firstCall.args[ 0 ].parameter, titlePage.parameter, 'parameter' );

		const field = handler.secondCall.args[ 0 ];
		assert.strictEqual( field.parameter, url, 'parameter' );
		assert.strictEqual( field.spec, urlPage.spec, 'specification of the template' );
		assert.strictEqual( field.$container[ 0 ], urlPage.$field[ 0 ], 'container under the field' );
		assert.strictEqual( field.$overlay, dialog.$overlay, 'overlay' );
		assert.strictEqual( field.originalValue, 'https://example.org/old', 'original value' );
		assert.strictEqual( field.getValue(), 'https://example.org/old', 'current value' );

		field.setInvalid( true );
		assert.true( urlPage.valueInput.hasFlag( 'invalid' ), 'the field can be marked as invalid' );
		field.setInvalid( false );
		// The input validates its value again, which is async
		await new Promise( ( resolve ) => {
			setTimeout( resolve );
		} );
		assert.false( urlPage.valueInput.hasFlag( 'invalid' ), 'and as valid again' );

		// The page is rebuilt with a changed value, e.g. when parts are reordered
		url.setValue( 'https://example.org/new' );
		addPages( dialog, handler, url );
		assert.strictEqual( handler.thirdCall.args[ 0 ].originalValue, 'https://example.org/old',
			'the original value is the value when the dialog opened' );
		assert.strictEqual( handler.thirdCall.args[ 0 ].getValue(), 'https://example.org/new', 'current value' );
	} );

	QUnit.test( 'checkParameterValues', async function ( assert ) {
		const dialog = Object.assign( makeDialog(), {
				pushPending: this.sandbox.spy(),
				popPending: this.sandbox.spy()
			} ),
			check = this.sandbox.stub().returns( Promise.resolve() ),
			[ page ] = addPages( dialog, ( field ) => field.addCheck( check ),
				makeParameter( 'url', 'https://example.org/old' ) );

		await dialog.checkParameterValues();
		assert.true( check.notCalled, 'an unchanged value is not checked' );
		assert.true( dialog.pushPending.notCalled, 'without checks to run, Done goes on at once' );

		page.valueInput.setValue( ' https://example.org/new ' );
		await dialog.checkParameterValues();
		assert.true( check.calledOnceWithExactly( 'https://example.org/new' ), 'a changed value is checked, trimmed' );

		this.sandbox.stub( mw.log, 'error' );
		this.sandbox.stub( mw.errorLogger, 'logError' );
		page.addValueCheck( () => Promise.reject( new Error( 'Broken' ) ) );
		assert.true( await dialog.checkParameterValues(), 'a check that fails does not stop Done' );

		page.addValueCheck( () => Promise.resolve( false ) );
		assert.false( await dialog.checkParameterValues(), 'a check that refuses stops Done' );
		assert.strictEqual( dialog.pushPending.callCount, 3, 'pending while checks run' );
		assert.strictEqual( dialog.popPending.callCount, dialog.pushPending.callCount,
			'the dialog is not pending after the checks' );
	} );

	QUnit.test( 'checkParameterValues waits for all checks', async function ( assert ) {
		const dialog = Object.assign( makeDialog(), {
				pushPending: this.sandbox.spy(),
				popPending: this.sandbox.spy()
			} ),
			slow = ve.createDeferred(),
			pages = addPages( dialog, ( field ) => field.addCheck(
				field.parameter.getName() === 'url' ?
					() => false :
					() => slow.promise()
			), makeParameter( 'url' ), makeParameter( 'title' ) );
		pages.forEach( ( page ) => page.valueInput.setValue( 'https://example.org/page' ) );

		let settled = false;
		const result = dialog.checkParameterValues().then( () => {
			settled = true;
		} );
		// Let the refusing check settle
		await new Promise( ( resolve ) => {
			setTimeout( resolve );
		} );
		assert.false( settled, 'a refusing check does not stop Done before the other checks are settled' );
		assert.true( dialog.popPending.notCalled, 'the dialog stays pending' );

		slow.resolve();
		await result;
		assert.true( settled, 'it settles when all checks are settled' );
		assert.true( dialog.popPending.calledOnce, 'the dialog is not pending after the checks' );
	} );

	QUnit.test( 'templateParameterPageTeardown event', function ( assert ) {
		const handler = this.sandbox.spy(),
			dialog = makeDialog(),
			[ urlPage ] = addPages( dialog, () => {}, makeParameter( 'url' ) ),
			titlePage = new ve.ui.MWParameterPage( makeParameter( 'title' ), { $overlay: $( '<div>' ) } );

		ve.init.target.on( 'templateParameterPageTeardown', handler );
		try {
			dialog.tearDownParameterPage( titlePage );
			assert.true( handler.notCalled, 'not fired for a page that was not set up' );

			dialog.tearDownParameterPage( urlPage );
			assert.true( handler.calledOnce, 'fired for a page that was set up' );
			assert.strictEqual( handler.firstCall.args[ 0 ].parameter, urlPage.parameter, 'parameter' );
			assert.strictEqual( handler.firstCall.args[ 0 ].$container[ 0 ], urlPage.$field[ 0 ],
				'container under the field' );

			dialog.tearDownParameterPage( urlPage );
			assert.true( handler.calledOnce, 'fired once for each page' );
		} finally {
			ve.init.target.off( 'templateParameterPageTeardown', handler );
		}
	} );

	QUnit.test( 'checkRequiredParameters runs the checks of parameter values', async function ( assert ) {
		const dialog = makeDialog(),
			check = this.sandbox.stub().returns( false ),
			[ page ] = addPages( dialog, ( field ) => field.addCheck( check ), makeParameter( 'url' ) );
		page.valueInput.setValue( 'https://example.org/page' );

		// Cite's citation dialog applies the template with its own process, which calls this
		await dialog.checkRequiredParameters().then(
			() => assert.true( false, 'it rejects' ),
			( error ) => assert.strictEqual( error, undefined, 'a check that refuses rejects it, with no value' )
		);
		assert.true( check.calledOnceWithExactly( 'https://example.org/page' ), 'the check runs' );
	} );
}
