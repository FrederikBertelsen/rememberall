using FluentAssertions;
using RememberAll.src.DTOs;
using RememberAll.src.DTOs.Create;
using RememberAllBackend.Tests.Base;
using RememberAllBackend.Tests.Fixtures;
using RememberAllBackend.Tests.Helpers;
using System.Net;

namespace RememberAllBackend.Tests.Integration.Api;

[Trait("Category", "Integration")]
public class EditingPresenceApiTests(IndividualDatabaseFixture fixture) : BaseIntegrationTest(fixture)
{
    [Fact]
    public async Task EnterEditing_ShowsEditorToOtherUsers()
    {
        // Arrange
        var (owner, ownerClient) = await AuthenticationHelper.CreateRegisterAndLoginAsync(Fixture, "Owner", "owner@example.com", "SecurePass123!@#");
        var (member, memberClient) = await AuthenticationHelper.CreateRegisterAndLoginAsync(Fixture, "Member", "member@example.com", "SecurePass123!@#");

        var createResponse = await ownerClient.PostAsJsonAsync("/api/lists", new CreateTodoListDto("Shared List"));
        var list = await createResponse.GetContentAsync<TodoListDto>();

        var inviteResponse = await ownerClient.PostAsJsonAsync("/api/invites", new CreateInviteDto(member.Email!, list.Id));
        var invite = await inviteResponse.GetContentAsync<InviteDto>();
        await memberClient.PatchAsync($"/api/invites/{invite.Id}/accept", null);

        // Act - owner enters edit mode
        var enterResponse = await ownerClient.PostAsync($"/api/lists/{list.Id}/editing", null);

        // Assert - owner sees themselves, member sees owner
        enterResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var ownerView = await enterResponse.GetContentAsync<ICollection<EditingUserDto>>();
        ownerView.Should().ContainSingle(e => e.UserId == owner.Id && e.UserName == "Owner");

        var memberResponse = await memberClient.GetAsync($"/api/lists/{list.Id}/editing");
        var memberView = await memberResponse.GetContentAsync<ICollection<EditingUserDto>>();
        memberView.Should().ContainSingle(e => e.UserId == owner.Id && e.UserName == "Owner");
    }

    [Fact]
    public async Task LeaveEditing_RemovesEditor()
    {
        // Arrange
        var (owner, ownerClient) = await AuthenticationHelper.CreateRegisterAndLoginAsync(Fixture, "Owner", "owner@example.com", "SecurePass123!@#");

        var createResponse = await ownerClient.PostAsJsonAsync("/api/lists", new CreateTodoListDto("My List"));
        var list = await createResponse.GetContentAsync<TodoListDto>();

        await ownerClient.PostAsync($"/api/lists/{list.Id}/editing", null);

        // Act
        var leaveResponse = await ownerClient.DeleteAsync($"/api/lists/{list.Id}/editing");

        // Assert
        leaveResponse.StatusCode.Should().Be(HttpStatusCode.NoContent);
        var getResponse = await ownerClient.GetAsync($"/api/lists/{list.Id}/editing");
        var editors = await getResponse.GetContentAsync<ICollection<EditingUserDto>>();
        editors.Should().BeEmpty();
    }

    [Fact]
    public async Task EnterEditing_WhenUserHasNoAccess_ReturnsForbidden()
    {
        // Arrange
        var (owner, ownerClient) = await AuthenticationHelper.CreateRegisterAndLoginAsync(Fixture, "Owner", "owner@example.com", "SecurePass123!@#");
        var (stranger, strangerClient) = await AuthenticationHelper.CreateRegisterAndLoginAsync(Fixture, "Stranger", "stranger@example.com", "SecurePass123!@#");

        var createResponse = await ownerClient.PostAsJsonAsync("/api/lists", new CreateTodoListDto("Private List"));
        var list = await createResponse.GetContentAsync<TodoListDto>();

        // Act
        var response = await strangerClient.PostAsync($"/api/lists/{list.Id}/editing", null);

        // Assert
        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task GetActiveEditors_WithNonExistentList_ReturnsForbidden()
    {
        // Arrange
        var (user, userClient) = await AuthenticationHelper.CreateRegisterAndLoginAsync(Fixture, "User", "user@example.com", "SecurePass123!@#");

        // Act
        var response = await userClient.GetAsync($"/api/lists/{Guid.NewGuid()}/editing");

        // Assert - unknown lists are indistinguishable from no-access lists
        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task GetActiveEditors_WhenUnauthenticated_ReturnsUnauthorized()
    {
        // Arrange
        var userClient = Fixture.Factory.CreateClient();

        // Act
        var response = await userClient.GetAsync($"/api/lists/{Guid.NewGuid()}/editing");

        // Assert
        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }
}
