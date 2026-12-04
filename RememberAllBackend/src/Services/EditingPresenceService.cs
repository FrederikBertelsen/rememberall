using RememberAll.src.DTOs;
using RememberAll.src.Exceptions;
using RememberAll.src.Repositories.Interfaces;
using RememberAll.src.Services.Interfaces;

namespace RememberAll.src.Services;

public class EditingPresenceService(
    EditingPresenceStore presenceStore,
    ITodoListRepository todoListRepository,
    IListAccessRepository listAccessRepository,
    IUserRepository userRepository,
    ICurrentUserService currentUserService) : IEditingPresenceService
{
    public async Task<ICollection<EditingUserDto>> EnterEditingAsync(Guid listId)
    {
        await EnsureListAccessAsync(listId);
        presenceStore.Heartbeat(listId, currentUserService.GetUserId(), DateTime.UtcNow);
        return await GetEditorsCore(listId);
    }

    public async Task LeaveEditingAsync(Guid listId)
    {
        await EnsureListAccessAsync(listId);
        presenceStore.Leave(listId, currentUserService.GetUserId());
    }

    public async Task<ICollection<EditingUserDto>> GetActiveEditorsAsync(Guid listId)
    {
        await EnsureListAccessAsync(listId);
        return await GetEditorsCore(listId);
    }

    private async Task<ICollection<EditingUserDto>> GetEditorsCore(Guid listId)
    {
        var editors = new List<EditingUserDto>();
        foreach (var userId in presenceStore.GetActiveEditorIds(listId, DateTime.UtcNow))
        {
            var user = await userRepository.GetUserByIdAsync(userId);
            if (user is not null)
                editors.Add(new EditingUserDto(userId, user.Name));
        }

        return editors;
    }

    private async Task EnsureListAccessAsync(Guid listId)
    {
        if (listId == Guid.Empty)
            throw new MissingValueException("List Id");

        var userId = currentUserService.GetUserId();

        // Access check first: no 404/403 oracle for lists the user cannot see
        if (!await listAccessRepository.UserHasAccessToListAsync(userId, listId))
            throw new ForbiddenException("User does not have access to this list.");

        if (!await todoListRepository.TodoListExistsByIdAsync(listId))
            throw new NotFoundException("List", "Id", listId);
    }
}
