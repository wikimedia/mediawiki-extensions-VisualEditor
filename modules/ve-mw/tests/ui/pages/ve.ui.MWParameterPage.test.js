QUnit.module( 've.ui.MWParameterPage', ve.test.utils.newMwEnvironment() );

QUnit.test( 'createValueInput', ( assert ) => {
	[
		[ undefined, '', ve.ui.MWLazyMultilineTextInputWidget ],
		[ 'content', '', ve.ui.MWLazyMultilineTextInputWidget ],

		[ 'line', '', ve.ui.MWLazyMultilineTextInputWidget ],
		[ 'line', '\n', ve.ui.MWLazyMultilineTextInputWidget ],

		[ 'number', '', ve.ui.MWLazyMultilineTextInputWidget ],

		[ 'boolean', '', ve.ui.MWLazyMultilineTextInputWidget ],
		[ 'boolean', '0', ve.ui.MWParameterCheckboxInputWidget ],
		[ 'boolean', '1', ve.ui.MWParameterCheckboxInputWidget ],
		[ 'boolean', '2', ve.ui.MWLazyMultilineTextInputWidget ],

		[ 'string', '', ve.ui.MWLazyMultilineTextInputWidget ],
		[ 'date', '', ve.ui.MWLazyMultilineTextInputWidget ],
		[ 'unbalanced-wikitext', '', ve.ui.MWLazyMultilineTextInputWidget ],
		[ 'unknown', '', ve.ui.MWLazyMultilineTextInputWidget ],

		[ 'url', '', OO.ui.TextInputWidget ],
		[ 'url', 'http://example.com', OO.ui.TextInputWidget ],
		[ 'url', 'BadUrl', ve.ui.MWLazyMultilineTextInputWidget ],

		[ 'wiki-page-name', '', mw.widgets.TitleInputWidget ],
		[ 'wiki-page-name', 'GoodTitle', mw.widgets.TitleInputWidget ],
		[ 'wiki-page-name', '[[BadTitle]]', ve.ui.MWLazyMultilineTextInputWidget ],

		[ 'wiki-user-name', '', mw.widgets.UserInputWidget ],
		[ 'wiki-user-name', 'GoodTitle', mw.widgets.UserInputWidget ],
		[ 'wiki-user-name', '[[BadTitle]]', ve.ui.MWLazyMultilineTextInputWidget ],

		[ 'wiki-file-name', '', mw.widgets.TitleInputWidget ],
		[ 'wiki-file-name', 'GoodTitle', mw.widgets.TitleInputWidget ],
		[ 'wiki-file-name', '[[BadTitle]]', ve.ui.MWLazyMultilineTextInputWidget ],

		[ 'wiki-template-name', '', mw.widgets.TitleInputWidget ],
		[ 'wiki-template-name', 'GoodTitle', mw.widgets.TitleInputWidget ],
		[ 'wiki-template-name', '[[BadTitle]]', ve.ui.MWLazyMultilineTextInputWidget ]
	].forEach( ( [ type, value, expected ] ) => {
		const transclusion = new ve.dm.MWTransclusionModel(),
			template = new ve.dm.MWTemplateModel( transclusion, {} ),
			parameter = new ve.dm.MWParameterModel( template, 'p', value );

		template.getSpec().setTemplateData( { params: { p: { type } } } );

		const page = new ve.ui.MWParameterPage( parameter ),
			input = page.createValueInput();

		assert.strictEqual( input.constructor.name, expected.prototype.constructor.name, `type: ${ type }, value: '${ value }'` );
	} );
} );

QUnit.test( 'suggestedvalues', ( assert ) => {
	[
		[ undefined, OO.ui.ComboBoxInputWidget ],
		[ 'content', OO.ui.ComboBoxInputWidget ],
		[ 'line', OO.ui.ComboBoxInputWidget ],
		[ 'number', OO.ui.ComboBoxInputWidget ],
		[ 'boolean', ve.ui.MWLazyMultilineTextInputWidget ],
		[ 'string', OO.ui.ComboBoxInputWidget ],
		[ 'date', ve.ui.MWLazyMultilineTextInputWidget ],
		[ 'unbalanced-wikitext', OO.ui.ComboBoxInputWidget ],
		[ 'unknown', OO.ui.ComboBoxInputWidget ],
		[ 'url', OO.ui.TextInputWidget ],
		[ 'wiki-page-name', mw.widgets.TitleInputWidget ],
		[ 'wiki-user-name', mw.widgets.UserInputWidget ],
		[ 'wiki-file-name', mw.widgets.TitleInputWidget ],
		[ 'wiki-template-name', mw.widgets.TitleInputWidget ]
	].forEach( ( [ type, expected ] ) => {
		const transclusion = new ve.dm.MWTransclusionModel(),
			template = new ve.dm.MWTemplateModel( transclusion, {} ),
			parameter = new ve.dm.MWParameterModel( template, 'p', '' );

		template.getSpec().setTemplateData( { params: { p: {
			type,
			suggestedvalues: [ 'example' ]
		} } } );

		const page = new ve.ui.MWParameterPage( parameter ),
			input = page.createValueInput();

		assert.strictEqual( input.constructor.name, expected.prototype.constructor.name, `${ type }: expected class` );
		if ( input instanceof OO.ui.ComboBoxInputWidget ) {
			assert.strictEqual( input.getMenu().getItemCount(), 1, `${ type }: 1 item in menu` );
			assert.strictEqual( input.getMenu().items[ 0 ].getData(), 'example', `${ type }: correct item in menu` );
		}
	} );
} );

QUnit.test( 'containsSomeValue', ( assert ) => {
	[
		[
			'', '', false,
			'empty'
		],
		[
			'some value', '', true,
			'not empty'
		],
		[
			'', 'some default', true,
			'empty is meaningful because it is different from the default'
		],
		[
			'some value', 'some default', true,
			'value is different from the default'
		],
		[
			'same', 'same', true,
			'the default is probably not meaningful, but we can not be sure'
		],
		[
			' ', '', true,
			'whitespace is probably not meaningful, but we do not want to make this decision here'
		],
		[
			'', ' ', true,
			'same for the default'
		]
	].forEach( ( [ value, defaultValue, expected, message ] ) => {
		const transclusion = new ve.dm.MWTransclusionModel(),
			template = new ve.dm.MWTemplateModel( transclusion, {} ),
			parameter = new ve.dm.MWParameterModel( template, 'p', value );

		template.getSpec().setTemplateData( { params: { p: { default: defaultValue } } } );

		const page = new ve.ui.MWParameterPage( parameter );

		assert.strictEqual( page.containsSomeValue(), expected, message );
	} );
} );

QUnit.test( 'checkValue', async function ( assert ) {
	const transclusion = new ve.dm.MWTransclusionModel(),
		template = new ve.dm.MWTemplateModel( transclusion, {} ),
		makePage = () => new ve.ui.MWParameterPage(
			new ve.dm.MWParameterModel( template, 'url', ' https://example.org/page ' ),
			{ $overlay: $( '<div>' ) }
		),
		page = makePage(),
		logError = this.sandbox.stub( mw.log, 'error' ),
		logToServer = this.sandbox.stub( mw.errorLogger, 'logError' );

	assert.true( await page.checkValue(), 'without checks, the value passes' );

	const check = this.sandbox.stub().returns( ve.createDeferred().resolve().promise() );
	page.addValueCheck( check );
	assert.true( await page.checkValue(), 'a check that resolves passes the value' );
	assert.true( check.calledOnceWithExactly( 'https://example.org/page' ), 'a check gets the trimmed value' );

	page.addValueCheck( () => ve.createDeferred().resolve( false ).promise() );
	assert.false( await page.checkValue(), 'a check that resolves with false refuses the value' );

	const slow = ve.createDeferred(),
		waiting = makePage();
	let settled = false;
	waiting.addValueCheck( () => false );
	waiting.addValueCheck( () => slow.promise() );
	const result = waiting.checkValue().then( () => {
		settled = true;
	} );
	// Let the refusing check settle
	await new Promise( ( resolve ) => {
		setTimeout( resolve );
	} );
	assert.false( settled, 'when a check refuses early, it waits for the other checks' );
	slow.resolve();
	await result;
	assert.true( settled, 'it settles when all checks are settled' );

	const failing = makePage(),
		error = new Error( 'Broken check' );
	failing.addValueCheck( () => {
		throw error;
	} );
	failing.addValueCheck( () => ve.createDeferred().reject( 'http' ).promise() );
	assert.true( await failing.checkValue(), 'checks that fail do not refuse the value' );
	assert.strictEqual( logError.callCount, 2, 'each failure is logged' );
	assert.true( logToServer.calledOnceWithExactly( error, 'error.visualeditor' ),
		'an error is also sent to the server' );
} );

QUnit.test( 'checkValue ignores a check that does not settle in time', async function ( assert ) {
	const transclusion = new ve.dm.MWTransclusionModel(),
		template = new ve.dm.MWTemplateModel( transclusion, {} ),
		page = new ve.ui.MWParameterPage(
			new ve.dm.MWParameterModel( template, 'url', 'https://example.org/page' ),
			{ $overlay: $( '<div>' ) }
		),
		logError = this.sandbox.stub( mw.log, 'error' ),
		logToServer = this.sandbox.stub( mw.errorLogger, 'logError' );
	this.sandbox.stub( ve.ui.MWParameterPage.static, 'valueCheckTimeout' ).value( 1 );

	page.addValueCheck( () => ve.createDeferred().promise() );
	assert.true( await page.checkValue(), 'the value passes' );
	assert.true( logError.calledOnce, 'it is logged' );
	assert.true( logToServer.notCalled, 'it is not sent to the server' );
} );

QUnit.test( 'setMarkedInvalid', async ( assert ) => {
	const transclusion = new ve.dm.MWTransclusionModel(),
		template = new ve.dm.MWTemplateModel( transclusion, {} );
	template.getSpec().setTemplateData( { params: { url: { type: 'url' } } } );
	const page = new ve.ui.MWParameterPage(
			new ve.dm.MWParameterModel( template, 'url', 'https://example.org/page' ),
			{ $overlay: $( '<div>' ) }
		),
		input = page.valueInput,
		// The input sets its flag after its validation, which is async
		validate = async () => {
			input.setValidityFlag();
			await new Promise( ( resolve ) => {
				setTimeout( resolve );
			} );
		};

	page.setMarkedInvalid( true );
	assert.true( input.hasFlag( 'invalid' ), 'the input is marked as invalid at once' );
	await validate();
	assert.true( input.hasFlag( 'invalid' ), 'the mark stays when the input validates its value again' );

	page.setMarkedInvalid( false );
	await validate();
	assert.false( input.hasFlag( 'invalid' ), 'without the mark, the value is valid' );

	input.setValue( 'not a URL' );
	await validate();
	assert.true( input.hasFlag( 'invalid' ), 'the input still uses its own validation' );
} );
