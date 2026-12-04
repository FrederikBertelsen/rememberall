using FluentAssertions;
using Moq;
using RememberAll.src.Entities;
using RememberAll.src.Exceptions;
using RememberAll.src.Repositories.Interfaces;
using RememberAll.src.Services;
using RememberAll.src.Services.Interfaces;
using RememberAllBackend.Tests.Helpers;

namespace RememberAllBackend.Tests.Unit.Services;

public class EditingPresenceServiceTests
{
    private readonly Mock<ITodoListRepository> _todoListRepo = new();
    private readonly Mock<IListAccessRepository> _listAccessRepo = new();
    private readonly Mock<IUserRepository> _userRepo = new();
    private readonly Mock<ICurrentUserService> _currentUser = new();
    private readonly EditingPresenceStore _store = new(TimeSpan.FromMinutes(2));

    private EditingPresenceService CreateService() =>
        new(_store, _todoListRepo.Object, _listAccessRepo.Object, _userRepo.Object, _currentUser.Object);

    private static readonly Guid ListId = Guid.NewGuid();

    public EditingPresenceServiceTests()
    {
        _todoListRepo.Setup(r => r.TodoListExistsByIdAsync(ListId)).ReturnsAsync(true);
    }

    private User SetupUser(Guid userId, string name)
    {
        var user = TestData.User().WithId(userId).WithName(name).Build();
        _userRepo.Setup(r => r.GetUserByIdAsync(userId)).ReturnsAsync(user);
        return user;
    }

    private void GiveAccess(Guid userId) =>
        _listAccessRepo.Setup(r => r.UserHasAccessToListAsync(userId, ListId)).ReturnsAsync(true);

    [Fact]
    public async Task EnterEditingAsync_RegistersCurrentUser()
    {
        var userId = Guid.NewGuid();
        _currentUser.Setup(c => c.GetUserId()).Returns(userId);
        GiveAccess(userId);
        SetupUser(userId, "Alice");

        var editors = await CreateService().EnterEditingAsync(ListId);

        editors.Should().ContainSingle();
        editors.First().UserId.Should().Be(userId);
        editors.First().UserName.Should().Be("Alice");
    }

    [Fact]
    public async Task GetActiveEditorsAsync_ReturnsNamesOfAllEditors()
    {
        var userA = Guid.NewGuid();
        var userB = Guid.NewGuid();
        _currentUser.Setup(c => c.GetUserId()).Returns(userA);
        GiveAccess(userA);
        GiveAccess(userB);
        SetupUser(userA, "Alice");
        SetupUser(userB, "Bob");

        var service = CreateService();
        await service.EnterEditingAsync(ListId);

        // Bob enters from his own session
        _currentUser.Setup(c => c.GetUserId()).Returns(userB);
        await service.EnterEditingAsync(ListId);

        var editors = await service.GetActiveEditorsAsync(ListId);

        editors.Should().HaveCount(2);
        editors.Select(e => e.UserName).Should().BeEquivalentTo(["Alice", "Bob"]);
    }

    [Fact]
    public async Task LeaveEditingAsync_RemovesCurrentUserOnly()
    {
        var userA = Guid.NewGuid();
        var userB = Guid.NewGuid();
        _currentUser.Setup(c => c.GetUserId()).Returns(userA);
        GiveAccess(userA);
        GiveAccess(userB);
        SetupUser(userA, "Alice");
        SetupUser(userB, "Bob");

        var service = CreateService();
        await service.EnterEditingAsync(ListId);

        _currentUser.Setup(c => c.GetUserId()).Returns(userB);
        await service.EnterEditingAsync(ListId);

        await service.LeaveEditingAsync(ListId);

        var editors = await service.GetActiveEditorsAsync(ListId);
        editors.Should().ContainSingle().Which.UserId.Should().Be(userA);
    }

    [Fact]
    public async Task EnterEditingAsync_ThrowsNotFound_WhenListMissing()
    {
        var userId = Guid.NewGuid();
        _currentUser.Setup(c => c.GetUserId()).Returns(userId);
        var missingId = Guid.NewGuid();
        _listAccessRepo.Setup(r => r.UserHasAccessToListAsync(userId, missingId)).ReturnsAsync(true);

        await CreateService().Invoking(s => s.EnterEditingAsync(missingId))
            .Should().ThrowAsync<NotFoundException>();
    }

    [Fact]
    public async Task EnterEditingAsync_ThrowsForbidden_WhenNoAccess()
    {
        var userId = Guid.NewGuid();
        _currentUser.Setup(c => c.GetUserId()).Returns(userId);
        _listAccessRepo.Setup(r => r.UserHasAccessToListAsync(userId, ListId)).ReturnsAsync(false);

        await CreateService().Invoking(s => s.EnterEditingAsync(ListId))
            .Should().ThrowAsync<ForbiddenException>();
    }

    [Fact]
    public async Task GetActiveEditorsAsync_SkipsDeletedUsers()
    {
        var userId = Guid.NewGuid();
        _currentUser.Setup(c => c.GetUserId()).Returns(userId);
        GiveAccess(userId);
        // user repository returns null (user deleted)

        var service = CreateService();
        _userRepo.Setup(r => r.GetUserByIdAsync(userId)).ReturnsAsync((User?)null);
        _ = await service.EnterEditingAsync(ListId);

        var editors = await service.GetActiveEditorsAsync(ListId);

        editors.Should().BeEmpty();
    }
}
