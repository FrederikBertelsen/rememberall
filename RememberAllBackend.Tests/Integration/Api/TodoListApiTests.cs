using FluentAssertions;
using RememberAll.src.DTOs;
using RememberAll.src.DTOs.Create;
using RememberAllBackend.Tests.Base;
using RememberAllBackend.Tests.Fixtures;
using RememberAllBackend.Tests.Helpers;
using System.Net;

namespace RememberAllBackend.Tests.Integration.Api;

[Trait("Category", "Integration")]
public class TodoListCreateTests(IndividualDatabaseFixture fixture) : BaseIntegrationTest(fixture)
{

    [Fact]
    public async Task CreateList_WithValidName_ReturnsListWithOwner()
    {
        // Arrange
        var (user, userClient) = await AuthenticationHelper.CreateRegisterAndLoginAsync(Fixture, "Alice", "alice@example.com", "SecurePass123!@#");

        // Act
        var response = await userClient.PostAsJsonAsync("/api/lists", new CreateTodoListDto("My List"));

        // Assert
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var list = await response.GetContentAsync<TodoListDto>();
        list.Name.Should().Be("My List");
        list.OwnerId.Should().Be(user.Id);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public async Task CreateList_WithEmptyName_ReturnsBadRequest(string emptyName)
    {
        // Arrange
        var (user, userClient) = await AuthenticationHelper.CreateRegisterAndLoginAsync(Fixture, "bob", "bob@example.com", "SecurePass123!@#");

        // Act
        var response = await userClient.PostAsJsonAsync("/api/lists", new CreateTodoListDto(emptyName));

        // Assert
        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }
}

[Trait("Category", "Integration")]
public class TodoListUpdateTests(IndividualDatabaseFixture fixture) : BaseIntegrationTest(fixture)
{
    [Fact]
    public async Task UpdateList_WhenOwner_RenamesList()
    {
        // Arrange
        var (owner, ownerClient) = await AuthenticationHelper.CreateRegisterAndLoginAsync(Fixture, "Owner", "owner@example.com", "SecurePass123!@#");

        var createResponse = await ownerClient.PostAsJsonAsync("/api/lists", new CreateTodoListDto("Original Name"));
        var list = await createResponse.GetContentAsync<TodoListDto>();

        // Act
        var response = await ownerClient.PatchAsJsonResponseAsync("/api/lists", new { list.Id, Name = "Renamed List" });

        // Assert
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var updated = await response.GetContentAsync<TodoListDto>();
        updated.Name.Should().Be("Renamed List");

        var getResponse = await ownerClient.GetAsync($"/api/lists/{list.Id}");
        var fetched = await getResponse.GetContentAsync<TodoListDto>();
        fetched.Name.Should().Be("Renamed List");
    }

    [Fact]
    public async Task UpdateList_WhenCollaborator_ReturnsForbidden()
    {
        // Arrange
        var (owner, ownerClient) = await AuthenticationHelper.CreateRegisterAndLoginAsync(Fixture, "Owner", "owner@example.com", "SecurePass123!@#");
        var (member, memberClient) = await AuthenticationHelper.CreateRegisterAndLoginAsync(Fixture, "Member", "member@example.com", "SecurePass123!@#");

        var createResponse = await ownerClient.PostAsJsonAsync("/api/lists", new CreateTodoListDto("Shared List"));
        var list = await createResponse.GetContentAsync<TodoListDto>();

        var inviteResponse = await ownerClient.PostAsJsonAsync("/api/invites", new CreateInviteDto(member.Email!, list.Id));
        var invite = await inviteResponse.GetContentAsync<InviteDto>();
        await memberClient.PatchAsync($"/api/invites/{invite.Id}/accept", null);

        // Act
        var response = await memberClient.PatchAsJsonResponseAsync("/api/lists", new { list.Id, Name = "Hijacked" });

        // Assert
        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task UpdateList_WhenStranger_ReturnsForbidden()
    {
        // Arrange
        var (owner, ownerClient) = await AuthenticationHelper.CreateRegisterAndLoginAsync(Fixture, "Owner", "owner@example.com", "SecurePass123!@#");
        var (_, strangerClient) = await AuthenticationHelper.CreateRegisterAndLoginAsync(Fixture, "Stranger", "stranger@example.com", "SecurePass123!@#");

        var createResponse = await ownerClient.PostAsJsonAsync("/api/lists", new CreateTodoListDto("Private List"));
        var list = await createResponse.GetContentAsync<TodoListDto>();

        // Act
        var response = await strangerClient.PatchAsJsonResponseAsync("/api/lists", new { list.Id, Name = "Hijacked" });

        // Assert
        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public async Task UpdateList_WithEmptyName_ReturnsBadRequest(string emptyName)
    {
        // Arrange
        var (owner, ownerClient) = await AuthenticationHelper.CreateRegisterAndLoginAsync(Fixture, "Owner", "owner@example.com", "SecurePass123!@#");

        var createResponse = await ownerClient.PostAsJsonAsync("/api/lists", new CreateTodoListDto("Original Name"));
        var list = await createResponse.GetContentAsync<TodoListDto>();

        // Act
        var response = await ownerClient.PatchAsJsonResponseAsync("/api/lists", new { list.Id, Name = emptyName });

        // Assert
        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task UpdateList_WithNonExistentId_ReturnsNotFound()
    {
        // Arrange
        var (owner, ownerClient) = await AuthenticationHelper.CreateRegisterAndLoginAsync(Fixture, "Owner", "owner@example.com", "SecurePass123!@#");

        // Act
        var response = await ownerClient.PatchAsJsonResponseAsync("/api/lists", new { Id = Guid.NewGuid(), Name = "Ghost" });

        // Assert
        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }
}

[Trait("Category", "Integration")]
public class TodoListReadTests(IndividualDatabaseFixture fixture) : BaseIntegrationTest(fixture)
{

    [Fact]
    public async Task GetListById_WhenOwner_ReturnsListDetails()
    {
        // Arrange
        var (user, userClient) = await AuthenticationHelper.CreateRegisterAndLoginAsync(Fixture, "bob", "bob@example.com", "SecurePass123!@#");

        var listResponse = await userClient.PostAsJsonAsync("/api/lists", new CreateTodoListDto("My List"));
        var list = await listResponse.GetContentAsync<TodoListDto>();

        // Act
        var response = await userClient.GetAsync($"/api/lists/{list.Id}");

        // Assert
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var retrieved = await response.GetContentAsync<TodoListDto>();
        retrieved.Id.Should().Be(list.Id);
        retrieved.Name.Should().Be("My List");
    }

    [Fact]
    public async Task GetListById_WithNonExistentId_ReturnsNotFound()
    {
        // Arrange
        var (user, userClient) = await AuthenticationHelper.CreateRegisterAndLoginAsync(Fixture, "bob", "bob@example.com", "SecurePass123!@#");

        var fakeId = Guid.NewGuid();

        // Act
        var response = await userClient.GetAsync($"/api/lists/{fakeId}");

        // Assert
        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }
}

[Trait("Category", "Integration")]
public class TodoListDeleteTests(IndividualDatabaseFixture fixture) : BaseIntegrationTest(fixture)
{

    [Fact]
    public async Task DeleteList_WhenOwner_RemovesListFromUser()
    {
        // Arrange
        var (user, userClient) = await AuthenticationHelper.CreateRegisterAndLoginAsync(Fixture, "bob", "bob@example.com", "SecurePass123!@#");

        var createResponse = await userClient.PostAsJsonAsync("/api/lists", new CreateTodoListDto("To Delete"));
        var list = await createResponse.GetContentAsync<TodoListDto>();

        // Act
        var deleteResponse = await userClient.DeleteAsync($"/api/lists/{list.Id}");

        // Assert
        deleteResponse.StatusCode.Should().Be(HttpStatusCode.NoContent);

        // Verify deletion
        var getResponse = await userClient.GetAsync($"/api/lists/{list.Id}");
        getResponse.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task DeleteList_WithNonExistentId_ReturnsNotFound()
    {
        // Arrange
        var (user, userClient) = await AuthenticationHelper.CreateRegisterAndLoginAsync(Fixture, "bob", "bob@example.com", "SecurePass123!@#");

        var fakeId = Guid.NewGuid();

        // Act
        var response = await userClient.DeleteAsync($"/api/lists/{fakeId}");

        // Assert
        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }
}
