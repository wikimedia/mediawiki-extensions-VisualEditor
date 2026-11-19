/**
 * @class
 * @extends ve.ui.ToolbarDialogTool
 * @constructor
 * @param {OO.ui.ToolGroup} toolGroup
 * @param {Object} [config] Configuration options
 */
ve.ui.EditCheckSuggestionsTool = function VeUiEditCheckSuggestionsTool() {
	ve.ui.EditCheckSuggestionsTool.super.apply( this, arguments );
	this.empty = false;
};
OO.inheritClass( ve.ui.EditCheckSuggestionsTool, ve.ui.ToolbarDialogTool );
ve.ui.EditCheckSuggestionsTool.static.name = 'editCheckSuggestions';
ve.ui.EditCheckSuggestionsTool.static.group = 'notices';
ve.ui.EditCheckSuggestionsTool.static.icon = 'lightbulb';
ve.ui.EditCheckSuggestionsTool.static.emptyIcon = 'lightbulbOutline';
ve.ui.EditCheckSuggestionsTool.static.title = OO.ui.deferMsg( 'editcheck-toolbar-suggestions-title' );
ve.ui.EditCheckSuggestionsTool.static.autoAddToCatchall = false;

ve.ui.EditCheckSuggestionsTool.prototype.onUpdateState = function () {
	const target = this.toolbar.getSurface().getTarget();
	if ( target.getDefaultMode() === 'source' ) {
		this.setDisabled( true );
		return;
	}
	const controller = target.editcheckController;
	if ( !controller ) {
		this.setDisabled( true );
		return;
	}
	this.setDisabled( !controller.suggestionsModeAvailable );
	this.setActive( controller.suggestionsVisible );
};

ve.ui.EditCheckSuggestionsTool.prototype.onSelect = function () {
	const controller = this.toolbar.getSurface().getTarget().editcheckController;
	if ( !controller ) {
		return;
	}
	controller.toggleSuggestionsVisible();
	this.setActive( controller.suggestionsVisible );
	ve.track( 'activity.' + this.getName(), { action: `toggled-${ controller.suggestionsVisible ? 'on' : 'off' }` } );
	// This would be done by the parent, but we're overriding it:
	ve.track( 'activity.' + this.getName(), { action: 'tool-used' } );
};

/**
 * Show or hide the empty state, used when there are no suggestions
 *
 * @param {boolean} empty There are no suggestions
 */
ve.ui.EditCheckSuggestionsTool.prototype.setEmpty = function ( empty ) {
	if ( this.empty === empty ) {
		return;
	}
	this.empty = empty;
	this.$element.toggleClass( 've-ui-editCheckSuggestionsTool-empty', empty );
	this.setIcon( empty ? this.constructor.static.emptyIcon : this.constructor.static.icon );
	this.updateThemeClasses();
};

/**
 * @inheritdoc
 *
 * In the empty state the tool can be on, but it shouldn't look progressive. The
 * theme reads this to decide the icon colour, so report it as inactive.
 *
 * We do not use CSS for this because the theme forces the blue colour. This
 * override has these effects:
 * - OO.ui.WikimediaUITheme#getElementClasses reads it, so the icon is not blue.
 *   This is the intended effect.
 * - OO.ui.MenuToolGroup#onUpdateState reads it to make the group label from the
 *   titles of active tools. If this tool moves into a MenuToolGroup (e.g. an
 *   overflow menu), the label does not include this tool in the empty state.
 */
ve.ui.EditCheckSuggestionsTool.prototype.isActive = function () {
	return ve.ui.EditCheckSuggestionsTool.super.prototype.isActive.call( this ) && !this.empty;
};

ve.ui.toolFactory.register( ve.ui.EditCheckSuggestionsTool );
